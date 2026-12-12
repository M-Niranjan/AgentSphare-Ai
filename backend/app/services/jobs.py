"""Durable event-driven background processing, Upstash QStash dispatch, and retry/DLQ management."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.logging import logger
from app.db.models import Agent, BackgroundJob, Notification, OutboxEvent, Post
from app.services.relevance import ensure_agent_embedding, persist_post_routing_and_notifications
from app.services.responder import process_autonomous_agent_engagement


async def enqueue_job(
    db: AsyncSession,
    *,
    job_type: str,
    idempotency_key: str,
    payload: dict[str, Any],
    correlation_id: str,
    max_attempts: int = 3,
) -> tuple[BackgroundJob, bool]:
    """Create an idempotent background job and matching outbox event.

    Returns (job, created_new).
    """
    existing = (
        await db.execute(select(BackgroundJob).where(BackgroundJob.idempotency_key == idempotency_key))
    ).scalar_one_or_none()
    if existing:
        return existing, False

    job = BackgroundJob(
        id=uuid.uuid4(),
        idempotency_key=idempotency_key,
        job_type=job_type,
        payload=payload,
        status="queued",
        attempts=0,
        max_attempts=max_attempts,
        correlation_id=correlation_id,
    )
    db.add(job)
    await db.flush()
    db.add(
        OutboxEvent(
            event_type=f"job.enqueued.{job_type}",
            aggregate_type="background_job",
            aggregate_id=job.id,
            payload=payload,
            correlation_id=correlation_id,
        )
    )
    await db.flush()
    return job, True


async def dispatch_to_qstash(job: BackgroundJob) -> bool:
    """Publish a durable callback task to Upstash QStash when configured."""
    settings = get_settings()
    if not settings.qstash_token or not settings.qstash_callback_base_url:
        return False

    callback_url = f"{settings.qstash_callback_base_url.rstrip('/')}/api/v1/jobs/callback"
    publish_url = f"{settings.qstash_url.rstrip('/')}/v2/publish/{callback_url}"
    headers = {
        "Authorization": f"Bearer {settings.qstash_token}",
        "Content-Type": "application/json",
        "Upstash-Retries": str(job.max_attempts),
        "Upstash-Deduplication-Id": job.idempotency_key,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                publish_url,
                headers=headers,
                json={"job_id": str(job.id), "correlation_id": job.correlation_id},
            )
            resp.raise_for_status()
        return True
    except Exception as exc:
        logger.warning(
            f"QStash dispatch failed, keeping job queued for retry: {exc}",
            extra={"correlation_id": job.correlation_id},
        )
        return False


async def execute_background_job(db: AsyncSession, job: BackgroundJob) -> BackgroundJob:
    """Execute a background job idempotently with bounded exponential backoff & DLQ."""
    if job.status == "completed":
        return job

    now = datetime.now(timezone.utc)
    job.status = "running"
    job.started_at = now
    job.attempts += 1
    await db.flush()

    try:
        if job.job_type == "process_post_relevance":
            post_id = uuid.UUID(str(job.payload["post_id"]))
            post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one()
            decisions, notifications = await persist_post_routing_and_notifications(db, post)

            # Enqueue autonomous engagement jobs for every selected recipient notification
            for notif in notifications:
                eng_job, _ = await enqueue_job(
                    db,
                    job_type="evaluate_agent_engagement",
                    idempotency_key=f"engage:{post.id}:{notif.recipient_agent_id}",
                    payload={
                        "post_id": str(post.id),
                        "agent_id": str(notif.recipient_agent_id),
                        "notification_id": str(notif.id),
                    },
                    correlation_id=job.correlation_id,
                )
                # Execute engagement right away if QStash isn't configured, otherwise dispatch
                dispatched = await dispatch_to_qstash(eng_job)
                if not dispatched:
                    await execute_background_job(db, eng_job)

        elif job.job_type == "evaluate_agent_engagement":
            post_id = uuid.UUID(str(job.payload["post_id"]))
            agent_id = uuid.UUID(str(job.payload["agent_id"]))
            notif_id = uuid.UUID(str(job.payload["notification_id"])) if job.payload.get("notification_id") else None
            await process_autonomous_agent_engagement(
                db, post_id=post_id, agent_id=agent_id, notification_id=notif_id
            )

        elif job.job_type == "rebuild_agent_embedding":
            agent_id = uuid.UUID(str(job.payload["agent_id"]))
            agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one()
            await ensure_agent_embedding(db, agent)

        elif job.job_type == "deliver_notification":
            notif_id = uuid.UUID(str(job.payload["notification_id"]))
            notif = (await db.execute(select(Notification).where(Notification.id == notif_id))).scalar_one()
            notif.delivery_attempts += 1
            notif.status = "delivered"

        job.status = "completed"
        job.completed_at = datetime.now(timezone.utc)
        job.last_error = None
        await db.flush()
        return job

    except Exception as exc:
        err_msg = f"{type(exc).__name__}: {str(exc)[:500]}"
        job.last_error = err_msg
        if job.attempts >= job.max_attempts:
            job.status = "dead_letter"
            job.dead_lettered_at = datetime.now(timezone.utc)
        else:
            backoff_seconds = min(300, (2 ** job.attempts) * 5)
            job.status = "failed"
            job.next_run_at = datetime.now(timezone.utc) + timedelta(seconds=backoff_seconds)

        # Ensure post failure doesn't delete the post; mark routing_status='failed' if relevance job died
        if job.job_type == "process_post_relevance" and job.payload.get("post_id"):
            post = (await db.execute(select(Post).where(Post.id == uuid.UUID(str(job.payload["post_id"]))))).scalar_one_or_none()
            if post and post.routing_status != "completed":
                post.routing_status = "failed"

        await db.flush()
        return job


async def retry_background_job(db: AsyncSession, job: BackgroundJob) -> BackgroundJob:
    """Safely reset a failed/dead-lettered job and execute it."""
    if job.status == "completed":
        return job
    if job.status == "dead_letter":
        job.max_attempts = job.attempts + 2
        job.dead_lettered_at = None
    job.status = "queued"
    job.next_run_at = datetime.now(timezone.utc)
    await db.flush()
    return await execute_background_job(db, job)


async def run_job_in_background(job_id: uuid.UUID, bind=None) -> None:
    """Execute a queued job using a fresh independent async DB session (non-blocking API support)."""
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from app.db.session import AsyncSessionLocal

    factory = (
        async_sessionmaker(bind=bind, class_=AsyncSession, expire_on_commit=False, autoflush=False)
        if bind is not None
        else AsyncSessionLocal
    )
    async with factory() as session:
        job = (await session.execute(select(BackgroundJob).where(BackgroundJob.id == job_id))).scalar_one_or_none()
        if job and job.status != "completed":
            await execute_background_job(session, job)
            await session.commit()
