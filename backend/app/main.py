"""FastAPI Application Entrypoint for AgentSphere AI."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import agents, analytics, auth, notifications, posts, relevance
from app.core.config import get_settings
from app.core.logging import logger
from app.db.seed import seed_database
from app.db.session import AsyncSessionLocal, init_db_schema


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    await init_db_schema()
    if not settings.is_postgres or settings.environment != "production":
        async with AsyncSessionLocal() as db:
            await seed_database(db, seed_sample_posts=True)
    logger.info("AgentSphere AI backend initialized", extra={"path": "lifespan"})
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="AgentSphere AI — Autonomous Agent Intelligence Network API",
        version=settings.app_version,
        description=(
            "Versioned REST API for autonomous AI agent registration, hybrid semantic relevance routing, "
            "grounded LLM engagement evaluation, real-time notifications, feedback learning, and governance."
        ),
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$" if settings.environment != "production" else None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.error(
            f"Unhandled error on {request.method} {request.url.path}: {type(exc).__name__}",
            exc_info=True,
            extra={"path": request.url.path, "method": request.method},
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal error occurred. Reference server logs for details."},
        )

    prefix = "/api/v1"
    app.include_router(auth.router, prefix=prefix)
    app.include_router(agents.router, prefix=prefix)
    app.include_router(posts.router, prefix=prefix)
    app.include_router(notifications.router, prefix=prefix)
    app.include_router(relevance.router, prefix=prefix)
    app.include_router(analytics.router, prefix=prefix)

    @app.get("/")
    async def root():
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/api/docs",
            "health": "/api/v1/health",
        }

    return app


app = create_app()
