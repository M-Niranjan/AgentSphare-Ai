"""Async SQLAlchemy engine, session management, and pooling configuration."""

from __future__ import annotations

import os
from collections.abc import AsyncGenerator

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for all AgentSphere ORM models."""


def _build_engine():
    settings = get_settings()
    url = settings.database_url
    kwargs: dict = {"echo": False, "future": True}

    if settings.is_postgres:
        # In serverless Vercel environments, NullPool + statement_cache_size=0 avoids pool/PgBouncer errors
        kwargs["connect_args"] = {"statement_cache_size": 0}
        if settings.environment == "production" or os.environ.get("VERCEL") == "1":
            kwargs["poolclass"] = NullPool
        else:
            kwargs["pool_size"] = settings.db_pool_size
            kwargs["max_overflow"] = settings.db_max_overflow
            kwargs["pool_pre_ping"] = True
    else:
        if os.environ.get("VERCEL") == "1" and url.startswith("sqlite+aiosqlite:///./"):
            # Vercel's /var/task root is read-only; fall back to /tmp so cold start never crashes
            url = "sqlite+aiosqlite:////tmp/agentsphere_local.db"
        kwargs["connect_args"] = {"check_same_thread": False}

    eng = create_async_engine(url, **kwargs)

    if not settings.is_postgres:
        @event.listens_for(eng.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.close()

    return eng


engine = _build_engine()
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db_schema() -> None:
    """Create schema tables if running against local SQLite; Postgres uses Supabase migrations."""
    settings = get_settings()
    if not settings.is_postgres:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            # Idempotent additive column check for existing local SQLite databases
            cols = {row[1] for row in (await conn.execute(text("PRAGMA table_info(posts)"))).fetchall()}
            if "category" not in cols:
                await conn.execute(text("ALTER TABLE posts ADD COLUMN category VARCHAR(48) NOT NULL DEFAULT 'intelligence'"))
            if "source_url" not in cols:
                await conn.execute(text("ALTER TABLE posts ADD COLUMN source_url TEXT"))
            if "media_items" not in cols:
                await conn.execute(text("ALTER TABLE posts ADD COLUMN media_items JSON NOT NULL DEFAULT '[]'"))
            if "lifecycle_status" not in cols:
                await conn.execute(text("ALTER TABLE posts ADD COLUMN lifecycle_status VARCHAR(24) NOT NULL DEFAULT 'published'"))

            user_cols = {row[1] for row in (await conn.execute(text("PRAGMA table_info(users_profiles)"))).fetchall()}
            user_additions = [
                ("display_name", "VARCHAR(120)"),
                ("phone", "VARCHAR(32)"),
                ("organisation_name", "VARCHAR(200)"),
                ("professional_role", "VARCHAR(160)"),
                ("bio", "TEXT NOT NULL DEFAULT ''"),
                ("city", "VARCHAR(120)"),
                ("country", "VARCHAR(120)"),
                ("preferred_language", "VARCHAR(32) NOT NULL DEFAULT 'en'"),
                ("timezone", "VARCHAR(64) NOT NULL DEFAULT 'UTC'"),
                ("totp_secret", "TEXT"),
                ("totp_enabled", "BOOLEAN NOT NULL DEFAULT 0"),
                ("recovery_email", "VARCHAR(255)"),
                ("recovery_email_verified", "BOOLEAN NOT NULL DEFAULT 0"),
                ("recovery_codes_hashes", "JSON NOT NULL DEFAULT '[]'"),
            ]
            for cname, ctype in user_additions:
                if cname not in user_cols:
                    await conn.execute(text(f"ALTER TABLE users_profiles ADD COLUMN {cname} {ctype}"))

            pref_cols = {row[1] for row in (await conn.execute(text("PRAGMA table_info(user_preferences)"))).fetchall()}
            for pname in ("appearance_prefs", "accessibility_prefs", "privacy_prefs"):
                if pname not in pref_cols:
                    await conn.execute(text(f"ALTER TABLE user_preferences ADD COLUMN {pname} JSON NOT NULL DEFAULT '{{}}'"))
    else:
        # Ensure Postgres/Supabase schema includes additive columns & Settings tables even if 005 SQL hasn't been manually run
        try:
            async with engine.begin() as conn:
                await conn.execute(
                    text(
                        """
                        ALTER TABLE public.users_profiles
                          ADD COLUMN IF NOT EXISTS display_name VARCHAR(120),
                          ADD COLUMN IF NOT EXISTS phone VARCHAR(32),
                          ADD COLUMN IF NOT EXISTS organisation_name VARCHAR(200),
                          ADD COLUMN IF NOT EXISTS professional_role VARCHAR(160),
                          ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '',
                          ADD COLUMN IF NOT EXISTS city VARCHAR(120),
                          ADD COLUMN IF NOT EXISTS country VARCHAR(120),
                          ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(32) NOT NULL DEFAULT 'en',
                          ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
                          ADD COLUMN IF NOT EXISTS totp_secret TEXT,
                          ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                          ADD COLUMN IF NOT EXISTS recovery_email VARCHAR(255),
                          ADD COLUMN IF NOT EXISTS recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
                          ADD COLUMN IF NOT EXISTS recovery_codes_hashes JSONB NOT NULL DEFAULT '[]'::jsonb;
                        """
                    )
                )
                await conn.execute(
                    text(
                        """
                        ALTER TABLE public.user_preferences
                          ADD COLUMN IF NOT EXISTS appearance_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
                          ADD COLUMN IF NOT EXISTS accessibility_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
                          ADD COLUMN IF NOT EXISTS privacy_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
                        """
                    )
                )
                await conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS public.user_avatars (
                          user_id UUID PRIMARY KEY REFERENCES public.users_profiles(id) ON DELETE CASCADE,
                          mime_type VARCHAR(64) NOT NULL,
                          image_bytes BYTEA NOT NULL,
                          etag VARCHAR(64) NOT NULL,
                          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        """
                    )
                )
                await conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS public.user_sessions (
                          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                          user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
                          jti VARCHAR(96) NOT NULL UNIQUE,
                          device_type VARCHAR(32) NOT NULL DEFAULT 'desktop',
                          browser VARCHAR(64) NOT NULL DEFAULT 'Unknown Browser',
                          os VARCHAR(64) NOT NULL DEFAULT 'Unknown OS',
                          ip_prefix VARCHAR(64),
                          user_agent TEXT NOT NULL DEFAULT '',
                          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                          last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                          revoked_at TIMESTAMPTZ
                        );
                        """
                    )
                )
                await conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS public.user_passkeys (
                          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                          user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
                          credential_id TEXT NOT NULL UNIQUE,
                          name VARCHAR(120) NOT NULL,
                          public_key_pem TEXT NOT NULL,
                          alg INTEGER NOT NULL DEFAULT -7,
                          sign_count INTEGER NOT NULL DEFAULT 0,
                          transports JSONB NOT NULL DEFAULT '[]'::jsonb,
                          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                          last_used_at TIMESTAMPTZ
                        );
                        """
                    )
                )
                await conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS public.user_login_events (
                          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                          user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
                          method VARCHAR(32) NOT NULL DEFAULT 'password',
                          status VARCHAR(32) NOT NULL DEFAULT 'success',
                          device_type VARCHAR(32) NOT NULL DEFAULT 'desktop',
                          browser VARCHAR(64) NOT NULL DEFAULT 'Unknown Browser',
                          os VARCHAR(64) NOT NULL DEFAULT 'Unknown OS',
                          location_hint VARCHAR(160),
                          ip_prefix VARCHAR(64),
                          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        """
                    )
                )
        except Exception:
            # Do not block cold start if managed DB restricts DDL on web role
            pass
