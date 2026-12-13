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
