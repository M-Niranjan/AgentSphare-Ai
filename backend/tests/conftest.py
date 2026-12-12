"""Pytest fixtures providing an isolated async database and FastAPI ASGI test client."""

from __future__ import annotations

import os
import tempfile
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Point settings to an isolated temporary SQLite file before importing app modules
_tmp_dir = tempfile.mkdtemp(prefix="agentsphere_test_")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{os.path.join(_tmp_dir, 'test.db')}"
os.environ["ENVIRONMENT"] = "test"
os.environ["LLM_PROVIDER"] = "local_deterministic"
os.environ["EMBEDDING_PROVIDER"] = "local_tfidf_svd"

from app.core.security import rate_limiter  # noqa: E402
from app.db.seed import seed_database  # noqa: E402
from app.db.session import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest_asyncio.fixture(scope="module")
async def test_engine():
    db_path = os.path.join(_tmp_dir, "test_module.db")
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}", connect_args={"check_same_thread": False})

    @event.listens_for(engine.sync_engine, "connect")
    def _set_fk(dbapi_connection, _rec):
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.close()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with session_factory() as db:
        await seed_database(db, seed_sample_posts=True)

    yield engine, session_factory
    await engine.dispose()


@pytest_asyncio.fixture()
async def db_session(test_engine) -> AsyncGenerator[AsyncSession, None]:
    _, session_factory = test_engine
    async with session_factory() as session:
        yield session


@pytest_asyncio.fixture()
async def client(test_engine) -> AsyncGenerator[AsyncClient, None]:
    rate_limiter.reset()
    _, session_factory = test_engine
    app = create_app()

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            try:
                yield session
            finally:
                await session.close()

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
