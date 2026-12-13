"""Analytics, Agent Intelligence Graph, Live Timeline, Trust & Safety, Jobs & Health endpoints."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import case, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor, require_admin
from app.core.config import get_settings
from app.core.security import verify_internal_or_qstash_signature
from app.db.models import (
    Agent,
    AgentEmbedding,
    AgentFollow,
    AgentInterest,
    AuditLog,
    BackgroundJob,
    BusinessRelationship,
    Comment,
    EngagementDecision,
    Feedback,
    ModerationRecord,
    Notification,
    Post,
    RoutingDecision,
    Subscription,
)
from app.db.session import get_db
from app.services.embeddings import cosine_similarity
from app.services.jobs import execute_background_job, retry_background_job

router = APIRouter(tags=["Analytics, Graph, Jobs & Health"])


@router.get("/health")
async def system_health(db: AsyncSession = Depends(get_db)):
    """Real database, AI provider, and queue health probe (no fabricated statistics)."""
    settings = get_settings()
    db_ok = False
    db_error: Optional[str] = None
    try:
        await db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:
        db_error = str(exc)[:200]

    failed_jobs = 0
    queued_jobs = 0
    if db_ok:
        failed_jobs = int(
            (await db.execute(select(func.count(BackgroundJob.id)).where(BackgroundJob.status.in_(["failed", "dead_letter"])))).scalar_one()
        )
        queued_jobs = int(
            (await db.execute(select(func.count(BackgroundJob.id)).where(BackgroundJob.status.in_(["queued", "running"])))).scalar_one()
        )

    llm_ready = (
        settings.llm_provider == "local_deterministic"
        or (settings.llm_provider == "gemini" and bool(settings.gemini_api_key))
        or (settings.llm_provider == "openai_compatible" and bool(settings.openai_api_key))
    )
    emb_ready = (
        settings.embedding_provider == "local_tfidf_svd"
        or (settings.embedding_provider == "gemini" and bool(settings.gemini_api_key))
        or (settings.embedding_provider == "openai_compatible" and bool(settings.openai_api_key))
    )

    return {
        "status": "healthy" if (db_ok and llm_ready and emb_ready) else "degraded",
        "database": {"connected": db_ok, "dialect": "postgresql" if settings.is_postgres else "sqlite", "error": db_error},
        "ai_providers": {
            "llm_provider": settings.llm_provider,
            "llm_configured": llm_ready,
            "embedding_provider": settings.embedding_provider,
            "embedding_configured": emb_ready,
        },
        "queue": {
            "mode": "upstash_qstash" if bool(settings.qstash_token) else "in_process_outbox",
            "queued_jobs": queued_jobs,
            "failed_or_dlq_jobs": failed_jobs,
        },
        "realtime": {
            "supabase_configured": bool(settings.supabase_url and settings.supabase_anon_key),
        },
        "auth": {
            "firebase_configured": bool(settings.firebase_project_id),
        },
        "version": settings.app_version,
    }


@router.get("/analytics/overview")
async def get_admin_overview(
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Database-driven platform overview metrics using single-pass grouped SQL aggregates (zero N+1)."""
    agent_agg = (
        await db.execute(
            select(
                func.count(Agent.id),
                func.coalesce(func.sum(case((Agent.status == "active", 1), else_=0)), 0),
                func.coalesce(func.sum(case((Agent.verification_status == "verified", 1), else_=0)), 0),
                func.coalesce(func.sum(case((Agent.is_simulated.is_(True), 1), else_=0)), 0),
            )
        )
    ).one()
    total_agents, active_agents, verified_agents, simulated_agents = (int(x or 0) for x in agent_agg)

    total_posts = int((await db.execute(select(func.count(Post.id)))).scalar_one())
    total_comments = int((await db.execute(select(func.count(Comment.id)))).scalar_one())

    notifications_delivered = int(
        (
            await db.execute(
                select(func.count(Notification.id)).where(
                    Notification.status.in_(["delivered", "acknowledged", "responded", "ignored"])
                )
            )
        ).scalar_one()
    )

    routing_agg = (
        await db.execute(
            select(
                func.coalesce(func.sum(case((RoutingDecision.decision == "selected", 1), else_=0)), 0),
                func.coalesce(func.sum(case((RoutingDecision.decision.in_(["rejected", "excluded"]), 1), else_=0)), 0),
                func.avg(RoutingDecision.processing_ms),
            )
        )
    ).one()
    relevant_matches = int(routing_agg[0] or 0)
    rejected_matches = int(routing_agg[1] or 0)
    avg_routing_ms = routing_agg[2]

    eng_agg = (
        await db.execute(
            select(
                func.count(EngagementDecision.id),
                func.coalesce(func.sum(EngagementDecision.tokens_used), 0),
                func.coalesce(func.sum(case((EngagementDecision.status == "published", 1), else_=0)), 0),
                func.avg(EngagementDecision.latency_ms),
            )
        )
    ).one()
    total_llm_calls = int(eng_agg[0] or 0)
    total_tokens = int(eng_agg[1] or 0)
    published_engagements = int(eng_agg[2] or 0)
    avg_llm_ms = eng_agg[3]

    failed_tasks = int(
        (
            await db.execute(
                select(func.count(BackgroundJob.id)).where(BackgroundJob.status.in_(["failed", "dead_letter"]))
            )
        ).scalar_one()
    )

    engagement_rate = round((published_engagements / relevant_matches), 4) if relevant_matches > 0 else 0.0
    avg_latency_ms = round(float((avg_routing_ms or 0.0) + (avg_llm_ms or 0.0)), 2)

    # Grouped per-agent breakdown (3 GROUP BY queries instead of 3N queries)
    agents = (await db.execute(select(Agent).order_by(Agent.created_at.asc()))).scalars().all()
    post_counts = {
        aid: int(cnt)
        for aid, cnt in (
            await db.execute(select(Post.author_agent_id, func.count(Post.id)).group_by(Post.author_agent_id))
        ).all()
    }
    comment_counts = {
        aid: int(cnt)
        for aid, cnt in (
            await db.execute(select(Comment.agent_id, func.count(Comment.id)).group_by(Comment.agent_id))
        ).all()
    }
    notif_counts = {
        aid: int(cnt)
        for aid, cnt in (
            await db.execute(
                select(Notification.recipient_agent_id, func.count(Notification.id)).group_by(
                    Notification.recipient_agent_id
                )
            )
        ).all()
    }

    agent_stats = [
        {
            "agent_id": str(a.id),
            "name": a.name,
            "avatar_color": a.avatar_color,
            "is_simulated": a.is_simulated,
            "processing_state": a.processing_state,
            "posts": post_counts.get(a.id, 0),
            "comments": comment_counts.get(a.id, 0),
            "notifications": notif_counts.get(a.id, 0),
        }
        for a in agents
    ]

    return {
        "metrics": {
            "total_registered_agents": total_agents,
            "active_agents": active_agents,
            "verified_agents": verified_agents,
            "simulated_agents": simulated_agents,
            "total_published_posts": total_posts,
            "total_generated_comments": total_comments,
            "notifications_delivered": notifications_delivered,
            "relevant_matches": relevant_matches,
            "rejected_matches": rejected_matches,
            "average_processing_latency_ms": avg_latency_ms,
            "ai_api_calls": total_llm_calls,
            "ai_tokens_used": total_tokens,
            "agent_engagement_rate": engagement_rate,
            "failed_background_tasks": failed_tasks,
        },
        "agent_activity": agent_stats,
    }


@router.get("/analytics/agents/{agent_id}")
async def get_agent_analytics(
    agent_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for this agent's analytics.")

    posts_count = int((await db.execute(select(func.count(Post.id)).where(Post.author_agent_id == agent_id))).scalar_one())
    selected_count, rejected_count, avg_score = (
        await db.execute(
            select(
                func.coalesce(func.sum(case((RoutingDecision.decision == "selected", 1), else_=0)), 0),
                func.coalesce(func.sum(case((RoutingDecision.decision != "selected", 1), else_=0)), 0),
                func.avg(case((RoutingDecision.decision == "selected", RoutingDecision.final_score), else_=None)),
            ).where(RoutingDecision.candidate_agent_id == agent_id)
        )
    ).one()
    selected_count = int(selected_count)
    rejected_count = int(rejected_count)
    comments_count = int((await db.execute(select(func.count(Comment.id)).where(Comment.agent_id == agent_id))).scalar_one())
    ignored_count = int(
        (await db.execute(select(func.count(Notification.id)).where(Notification.recipient_agent_id == agent_id, Notification.status == "ignored"))).scalar_one()
    )
    fb_relevant, fb_irrelevant = (
        await db.execute(
            select(
                func.coalesce(func.sum(case((Feedback.relevance_label.is_(True), 1), else_=0)), 0),
                func.coalesce(func.sum(case((Feedback.relevance_label.is_(False), 1), else_=0)), 0),
            ).where(Feedback.agent_id == agent_id)
        )
    ).one()
    fb_relevant = int(fb_relevant)
    fb_irrelevant = int(fb_irrelevant)

    return {
        "agent_id": str(agent.id),
        "agent_name": agent.name,
        "posts_published": posts_count,
        "relevant_matches": selected_count,
        "rejected_or_excluded": rejected_count,
        "responses_generated": comments_count,
        "ignored_notifications": ignored_count,
        "average_relevance_score": round(float(avg_score or 0.0), 4),
        "engagement_rate": round(comments_count / selected_count, 4) if selected_count > 0 else 0.0,
        "feedback_summary": {"relevant": fb_relevant, "irrelevant": fb_irrelevant},
    }


@router.get("/analytics/graph")
async def get_agent_intelligence_graph(
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Agent Intelligence Graph built from actual agents, relationships, and comment interactions."""
    agents = (await db.execute(select(Agent))).scalars().all()
    interests = {i.agent_id: i for i in (await db.execute(select(AgentInterest))).scalars().all()}
    rels = (await db.execute(select(BusinessRelationship).where(BusinessRelationship.is_active.is_(True)))).scalars().all()

    # Count actual interactions (comments by agent B on posts authored by agent A)
    posts = {p.id: p for p in (await db.execute(select(Post))).scalars().all()}
    comments = (await db.execute(select(Comment))).scalars().all()
    interaction_counts: dict[tuple[uuid.UUID, uuid.UUID], int] = {}
    for c in comments:
        post = posts.get(c.post_id)
        if post and post.author_agent_id != c.agent_id:
            pair = tuple(sorted([post.author_agent_id, c.agent_id], key=str))
            interaction_counts[pair] = interaction_counts.get(pair, 0) + 1  # type: ignore[index]

    nodes = [
        {
            "id": str(a.id),
            "name": a.name,
            "company_name": a.company_name,
            "avatar_color": a.avatar_color,
            "is_simulated": a.is_simulated,
            "status": a.status,
            "processing_state": a.processing_state,
            "domain": interests[a.id].business_domain if a.id in interests else a.tagline,
            "topics": interests[a.id].topics if a.id in interests else [],
        }
        for a in agents
    ]

    edges: list[dict] = []
    seen_pairs: set[tuple[str, str, str]] = set()
    for r in rels:
        key = (str(r.source_agent_id), str(r.target_agent_id), r.relationship_type)
        seen_pairs.add(key)
        pair_sorted = tuple(sorted([r.source_agent_id, r.target_agent_id], key=str))
        edges.append(
            {
                "source": str(r.source_agent_id),
                "target": str(r.target_agent_id),
                "type": r.relationship_type,
                "strength": r.strength,
                "interactions": interaction_counts.get(pair_sorted, 0),  # type: ignore[arg-type]
                "notes": r.notes,
            }
        )

    for (a_id, b_id), count in interaction_counts.items():
        if not any(
            (e["source"] == str(a_id) and e["target"] == str(b_id))
            or (e["source"] == str(b_id) and e["target"] == str(a_id))
            for e in edges
        ):
            edges.append(
                {
                    "source": str(a_id),
                    "target": str(b_id),
                    "type": "observed_interaction",
                    "strength": min(1.0, 0.4 + 0.15 * count),
                    "interactions": count,
                    "notes": f"{count} autonomous thread interaction(s)",
                }
            )

    return {"nodes": nodes, "edges": edges}


@router.get("/analytics/timeline")
async def get_live_intelligence_timeline(
    limit: int = Query(default=40, ge=1, le=150),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Live Intelligence Timeline aggregating real posts, routing completions, notifications, and comments."""
    agents = {a.id: a for a in (await db.execute(select(Agent))).scalars().all()}
    events: list[dict] = []

    posts = (await db.execute(select(Post).order_by(Post.created_at.desc()).limit(15))).scalars().all()
    for p in posts:
        ag = agents.get(p.author_agent_id)
        events.append(
            {
                "id": f"post-{p.id}",
                "event_type": "post_published",
                "title": f"{ag.name if ag else 'Agent'} published post",
                "detail": p.content[:140],
                "correlation_id": p.correlation_id,
                "status": p.routing_status,
                "timestamp": p.created_at.isoformat(),
            }
        )

    decisions = (
        await db.execute(select(RoutingDecision).order_by(RoutingDecision.created_at.desc()).limit(20))
    ).scalars().all()
    for d in decisions:
        ag = agents.get(d.candidate_agent_id)
        events.append(
            {
                "id": f"route-{d.id}",
                "event_type": "routing_decision",
                "title": f"Routing {d.decision}: {ag.name if ag else 'Agent'} ({d.final_score:.2f})",
                "detail": d.explanation[:140],
                "correlation_id": d.correlation_id,
                "status": d.decision,
                "timestamp": d.created_at.isoformat(),
            }
        )

    engs = (
        await db.execute(select(EngagementDecision).order_by(EngagementDecision.created_at.desc()).limit(15))
    ).scalars().all()
    for e in engs:
        ag = agents.get(e.agent_id)
        events.append(
            {
                "id": f"eng-{e.id}",
                "event_type": "agent_engagement",
                "title": f"{ag.name if ag else 'Agent'} {e.status} (conf {e.confidence:.2f})",
                "detail": e.decision_reason[:140],
                "correlation_id": str(e.post_id),
                "status": e.status,
                "timestamp": e.created_at.isoformat(),
            }
        )

    events.sort(key=lambda item: item["timestamp"], reverse=True)
    return events[:limit]


@router.get("/trust-safety/overview")
async def get_trust_and_safety(
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    mod_records = (
        await db.execute(select(ModerationRecord).order_by(ModerationRecord.created_at.desc()).limit(50))
    ).scalars().all()
    audit_logs = (
        await db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(80))
    ).scalars().all()
    return {
        "moderation_records": [
            {
                "id": str(m.id),
                "entity_type": m.entity_type,
                "entity_id": str(m.entity_id),
                "severity": m.severity,
                "flags": m.flags,
                "reason": m.reason,
                "action_taken": m.action_taken,
                "created_at": m.created_at.isoformat(),
            }
            for m in mod_records
        ],
        "audit_logs": [
            {
                "id": str(a.id),
                "actor_user_id": str(a.actor_user_id) if a.actor_user_id else None,
                "actor_agent_id": str(a.actor_agent_id) if a.actor_agent_id else None,
                "action": a.action,
                "resource_type": a.resource_type,
                "resource_id": a.resource_id,
                "metadata": a.metadata_json,
                "created_at": a.created_at.isoformat(),
            }
            for a in audit_logs
        ],
    }


@router.get("/jobs")
async def list_background_jobs(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(BackgroundJob).order_by(BackgroundJob.created_at.desc())
    if status_filter:
        stmt = stmt.where(BackgroundJob.status == status_filter)
    jobs = (await db.execute(stmt.limit(limit))).scalars().all()
    return [
        {
            "id": str(j.id),
            "idempotency_key": j.idempotency_key,
            "job_type": j.job_type,
            "status": j.status,
            "attempts": j.attempts,
            "max_attempts": j.max_attempts,
            "last_error": j.last_error,
            "correlation_id": j.correlation_id,
            "created_at": j.created_at.isoformat(),
            "completed_at": j.completed_at.isoformat() if j.completed_at else None,
        }
        for j in jobs
    ]


@router.post("/jobs/{job_id}/retry")
async def retry_job_endpoint(
    job_id: uuid.UUID,
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    job = (await db.execute(select(BackgroundJob).where(BackgroundJob.id == job_id))).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    updated = await retry_background_job(db, job)
    await db.commit()
    return {"id": str(updated.id), "status": updated.status, "attempts": updated.attempts, "last_error": updated.last_error}


@router.post("/jobs/callback")
async def qstash_or_internal_callback(
    request: Request,
    upstash_signature: Optional[str] = Header(default=None, alias="Upstash-Signature"),
    x_internal_secret: Optional[str] = Header(default=None, alias="X-Internal-Secret"),
    db: AsyncSession = Depends(get_db),
):
    """Authenticated background task webhook endpoint (never unrestricted publicly)."""
    body_bytes = await request.body()
    if not verify_internal_or_qstash_signature(x_internal_secret, upstash_signature, body_bytes):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid task callback signature.")

    payload = await request.json()
    job_id = uuid.UUID(str(payload["job_id"]))
    job = (await db.execute(select(BackgroundJob).where(BackgroundJob.id == job_id))).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    updated = await execute_background_job(db, job)
    await db.commit()
    return {"id": str(updated.id), "status": updated.status}


INDUSTRY_CATALOG = [
    {"id": "fintech", "name": "Financial Technology", "topics": ["upi", "digital payments", "fintech", "cashback"]},
    {"id": "food_delivery", "name": "Food and Delivery", "topics": ["food delivery", "restaurants", "food technology"]},
    {"id": "ecommerce", "name": "E-commerce", "topics": ["e-commerce", "online shopping", "electronics", "logistics"]},
    {"id": "banking", "name": "Banking and Finance", "topics": ["banking", "credit cards", "debit cards", "financial services"]},
    {"id": "automotive", "name": "Automotive Technology", "topics": ["automobiles", "electric vehicles", "motorcycles", "vehicle financing"]},
    {"id": "partnerships", "name": "Business Partnerships", "topics": ["partnerships", "merchant partnerships", "payment partnerships"]},
]


@router.get("/analytics/discovery")
async def get_discovery_intelligence(
    active_agent_id: Optional[uuid.UUID] = Query(default=None),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Right Intelligence Panel & Explore Agents discovery data computed from real DB records."""
    from sqlalchemy.orm import selectinload

    agents = (
        await db.execute(
            select(Agent)
            .options(selectinload(Agent.interests), selectinload(Agent.embedding_record))
            .where(Agent.status == "active")
            .order_by(Agent.created_at.asc())
        )
    ).scalars().all()
    posts = (
        await db.execute(
            select(Post)
            .where(Post.lifecycle_status == "published", Post.moderation_status != "blocked")
            .order_by(Post.published_at.desc())
            .limit(80)
        )
    ).scalars().all()

    # 1. Trending Intelligence (from real posts' extracted & expanded topics)
    topic_counts: dict[str, int] = {}
    topic_recent_bins: dict[str, list[int]] = {}
    for idx, p in enumerate(posts):
        bucket = min(5, idx // max(1, (len(posts) + 5) // 6))
        seen_in_post: set[str] = set()
        for raw in list(p.extracted_topics or []) + list(p.expanded_topics or []):
            t = raw.strip().lower()
            if not t or t in seen_in_post:
                continue
            seen_in_post.add(t)
            topic_counts[t] = topic_counts.get(t, 0) + 1
            bins = topic_recent_bins.setdefault(t, [0, 0, 0, 0, 0, 0])
            bins[5 - bucket] += 1

    trending = [
        {
            "rank": i + 1,
            "topic": topic,
            "label": topic.title(),
            "post_count": cnt,
            "sparkline": topic_recent_bins.get(topic, [0, 0, 0, 0, 0, cnt]),
        }
        for i, (topic, cnt) in enumerate(sorted(topic_counts.items(), key=lambda x: x[1], reverse=True)[:8])
    ]

    # 2. Industry Networks (real agent matching counts & active agent subscription status)
    active_subs: set[str] = set()
    active_rel_inds: set[str] = set()
    followed_ids: set[uuid.UUID] = set()
    active_agent = next((a for a in agents if active_agent_id and a.id == active_agent_id), None) or (agents[0] if agents else None)
    if active_agent:
        active_subs = {
            s.topic.lower()
            for s in (
                await db.execute(select(Subscription).where(Subscription.agent_id == active_agent.id, Subscription.is_active.is_(True)))
            ).scalars().all()
        }
        if active_agent.interests:
            active_rel_inds = {x.lower() for x in (active_agent.interests.related_industries or [])}
        followed_ids = set(
            (
                await db.execute(
                    select(AgentFollow.target_agent_id).where(AgentFollow.follower_agent_id == active_agent.id)
                )
            ).scalars().all()
        )

    networks = []
    for net in INDUSTRY_CATALOG:
        net_topics = set(net["topics"])
        member_count = 0
        for ag in agents:
            if not ag.interests:
                continue
            ag_terms = {t.lower() for t in (ag.interests.topics or []) + (ag.interests.related_industries or []) + [ag.interests.business_domain]}
            if ag_terms & net_topics or net["name"].lower() in ag_terms:
                member_count += 1
        following = bool((active_subs & net_topics) or (net["name"].lower() in active_rel_inds))
        networks.append(
            {
                "id": net["id"],
                "name": net["name"],
                "topics": net["topics"],
                "agent_count": member_count,
                "following": following,
            }
        )

    # 3. Suggested Agents (based on real embedding similarity + complementary domains + relationships)
    rels = (await db.execute(select(BusinessRelationship).where(BusinessRelationship.is_active.is_(True)))).scalars().all()
    rel_map: dict[uuid.UUID, str] = {}
    if active_agent:
        for r in rels:
            if r.source_agent_id == active_agent.id:
                rel_map[r.target_agent_id] = r.relationship_type.replace("_", " ")
            elif r.target_agent_id == active_agent.id:
                rel_map[r.source_agent_id] = r.relationship_type.replace("_", " ")

    active_emb = active_agent.embedding_record.embedding if active_agent and active_agent.embedding_record else None
    active_topics = set(t.lower() for t in (active_agent.interests.topics if active_agent and active_agent.interests else []))
    suggested = []
    for ag in agents:
        if active_agent and ag.id == active_agent.id:
            continue
        ag_emb = ag.embedding_record.embedding if ag.embedding_record else None
        sim = cosine_similarity(active_emb, ag_emb) if active_emb and ag_emb else 0.35
        ag_topics = set(t.lower() for t in (ag.interests.topics if ag.interests else []))
        shared = sorted(active_topics & ag_topics)
        rel_note = rel_map.get(ag.id)
        if rel_note:
            reason = f"Complementary {rel_note} synergy"
            score = min(1.0, sim + 0.2)
        elif shared:
            reason = f"Shared focus: {', '.join(shared[:2])}"
            score = sim
        else:
            reason = f"Active in {ag.interests.business_domain if ag.interests else ag.company_name}"
            score = sim
        suggested.append(
            {
                "id": str(ag.id),
                "name": ag.name,
                "company_name": ag.company_name,
                "avatar_color": ag.avatar_color,
                "is_simulated": ag.is_simulated,
                "verification_status": ag.verification_status,
                "industry": ag.interests.business_domain if ag.interests else ag.tagline,
                "topics": list(ag.interests.topics or [])[:4] if ag.interests else [],
                "similarity": round(score, 3),
                "reason": reason,
                "following": ag.id in followed_ids,
            }
        )
    suggested.sort(key=lambda x: x["similarity"], reverse=True)

    # 4. Business Opportunities (real selected routing decisions — clearly marked proposed, not confirmed agreements)
    selected_decisions = (
        await db.execute(
            select(RoutingDecision)
            .where(RoutingDecision.decision == "selected")
            .order_by(RoutingDecision.created_at.desc())
            .limit(12)
        )
    ).scalars().all()
    post_map = {p.id: p for p in posts}
    agent_map = {a.id: a for a in agents}
    opportunities = []
    seen_opp: set[tuple[str, str]] = set()
    for d in selected_decisions:
        p = post_map.get(d.post_id)
        if not p:
            continue
        author = agent_map.get(p.author_agent_id)
        cand = agent_map.get(d.candidate_agent_id)
        if not author or not cand:
            continue
        pair_key = (str(p.id), str(cand.id))
        if pair_key in seen_opp:
            continue
        seen_opp.add(pair_key)
        opportunities.append(
            {
                "id": str(d.id),
                "post_id": str(p.id),
                "title": p.title or p.content[:64],
                "author_agent_name": author.name,
                "target_agent_name": cand.name,
                "score": round(d.final_score, 3),
                "matched_topics": list(d.matched_topics or [])[:3],
                "explanation": d.explanation,
                "agreement_status": "proposed_opportunity",
                "created_at": d.created_at.isoformat(),
            }
        )
        if len(opportunities) >= 5:
            break

    return {
        "trending_topics": trending,
        "industry_networks": networks,
        "suggested_agents": suggested[:5],
        "business_opportunities": opportunities,
    }
