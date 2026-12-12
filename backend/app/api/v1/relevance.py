"""Relevance Intelligence, Neural Routing Explorer, Simulation Lab, Threshold Playground & Evaluation."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor, require_admin
from app.db.models import (
    Agent,
    AuditLog,
    EngagementDecision,
    EvaluationExample,
    Notification,
    Organisation,
    PlatformSetting,
    Post,
    RoutingDecision,
)
from app.db.session import get_db
from app.schemas.common import (
    RelevanceWeightsUpdate,
    RoutingDecisionOut,
    SimulateRoutingRequest,
)
from app.services.relevance import (
    evaluate_post_relevance,
    get_platform_relevance_config,
)

router = APIRouter(prefix="/relevance", tags=["Relevance Intelligence"])


@router.get("/posts/{post_id}/decisions", response_model=list[RoutingDecisionOut])
async def get_post_routing_decisions(
    post_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve full routing breakdown (selected, rejected, excluded) + engagement outcomes for Neural Routing Explorer."""
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")

    decisions = (
        await db.execute(
            select(RoutingDecision).where(RoutingDecision.post_id == post_id).order_by(RoutingDecision.final_score.desc())
        )
    ).scalars().all()
    if not decisions:
        return []

    agent_ids = [d.candidate_agent_id for d in decisions]
    agents = {a.id: a for a in (await db.execute(select(Agent).where(Agent.id.in_(agent_ids)))).scalars().all()}
    eng_map = {
        e.agent_id: e
        for e in (await db.execute(select(EngagementDecision).where(EngagementDecision.post_id == post_id))).scalars().all()
    }
    notif_map = {
        n.recipient_agent_id: n
        for n in (await db.execute(select(Notification).where(Notification.post_id == post_id))).scalars().all()
    }

    out: list[RoutingDecisionOut] = []
    for d in decisions:
        ag = agents.get(d.candidate_agent_id)
        eng = eng_map.get(d.candidate_agent_id)
        notif = notif_map.get(d.candidate_agent_id)
        out.append(
            RoutingDecisionOut(
                id=d.id,
                post_id=d.post_id,
                candidate_agent_id=d.candidate_agent_id,
                candidate_agent_name=ag.name if ag else None,
                candidate_company_name=ag.company_name if ag else None,
                candidate_avatar_color=ag.avatar_color if ag else None,
                candidate_is_simulated=ag.is_simulated if ag else None,
                semantic_score=d.semantic_score,
                subscription_score=d.subscription_score,
                relationship_score=d.relationship_score,
                feedback_score=d.feedback_score,
                final_score=d.final_score,
                threshold_used=d.threshold_used,
                decision=d.decision,  # type: ignore[arg-type]
                matched_topics=list(d.matched_topics or []),
                excluded_hits=list(d.excluded_hits or []),
                explanation=d.explanation,
                processing_ms=d.processing_ms,
                correlation_id=d.correlation_id,
                engagement_decision={
                    "should_engage": eng.should_engage,
                    "decision_reason": eng.decision_reason,
                    "confidence": eng.confidence,
                    "proposed_comment": eng.proposed_comment,
                    "status": eng.status,
                    "provider_used": eng.provider_used,
                    "safety_flags": eng.safety_flags,
                }
                if eng
                else None,
                notification_status=notif.status if notif else None,
                created_at=d.created_at,
            )
        )
    return out


@router.get("/decisions", response_model=list[RoutingDecisionOut])
async def list_recent_routing_decisions(
    limit: int = Query(default=50, ge=1, le=200),
    decision_filter: Optional[str] = Query(default=None, alias="decision"),
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(RoutingDecision).order_by(RoutingDecision.created_at.desc())
    if decision_filter:
        stmt = stmt.where(RoutingDecision.decision == decision_filter)
    decisions = (await db.execute(stmt.limit(limit))).scalars().all()
    agent_ids = list({d.candidate_agent_id for d in decisions})
    agents = {a.id: a for a in (await db.execute(select(Agent).where(Agent.id.in_(agent_ids)))).scalars().all()} if agent_ids else {}

    return [
        RoutingDecisionOut(
            id=d.id,
            post_id=d.post_id,
            candidate_agent_id=d.candidate_agent_id,
            candidate_agent_name=agents[d.candidate_agent_id].name if d.candidate_agent_id in agents else None,
            candidate_company_name=agents[d.candidate_agent_id].company_name if d.candidate_agent_id in agents else None,
            candidate_avatar_color=agents[d.candidate_agent_id].avatar_color if d.candidate_agent_id in agents else None,
            candidate_is_simulated=agents[d.candidate_agent_id].is_simulated if d.candidate_agent_id in agents else None,
            semantic_score=d.semantic_score,
            subscription_score=d.subscription_score,
            relationship_score=d.relationship_score,
            feedback_score=d.feedback_score,
            final_score=d.final_score,
            threshold_used=d.threshold_used,
            decision=d.decision,  # type: ignore[arg-type]
            matched_topics=list(d.matched_topics or []),
            excluded_hits=list(d.excluded_hits or []),
            explanation=d.explanation,
            processing_ms=d.processing_ms,
            correlation_id=d.correlation_id,
            created_at=d.created_at,
        )
        for d in decisions
    ]


@router.post("/simulate")
async def simulate_routing_lab(
    payload: SimulateRoutingRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Routing Simulation Lab & Threshold Playground: dry-run post routing without publishing or notifying."""
    author = (await db.execute(select(Agent).where(Agent.id == payload.author_agent_id))).scalar_one_or_none()
    if not author:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Author agent not found.")
    org = (await db.execute(select(Organisation).where(Organisation.id == author.organisation_id))).scalar_one()

    normalized, extracted, expanded, _, emb_model, emb_dim, evaluated = await evaluate_post_relevance(
        db,
        author_agent=author,
        author_org_industry=org.industry,
        title=payload.title,
        content=payload.content,
        override_threshold=payload.override_threshold,
        override_weights=payload.weights,
    )

    return {
        "dry_run": True,
        "author_agent": {"id": str(author.id), "name": author.name, "company_name": author.company_name},
        "normalized_content": normalized,
        "extracted_topics": extracted,
        "expanded_topics": expanded,
        "embedding_model": emb_model,
        "embedding_dim": emb_dim,
        "candidates": [
            {
                "candidate_agent_id": str(c.agent_id),
                "candidate_agent_name": c.agent_name,
                "candidate_company_name": c.company_name,
                "avatar_color": c.avatar_color,
                "is_simulated": c.is_simulated,
                "semantic_score": c.semantic_score,
                "subscription_score": c.subscription_score,
                "relationship_score": c.relationship_score,
                "feedback_score": c.feedback_score,
                "final_score": c.final_score,
                "threshold_used": c.threshold_used,
                "decision": c.decision,
                "matched_topics": c.matched_topics,
                "excluded_hits": c.excluded_hits,
                "explanation": c.explanation,
                "processing_ms": c.processing_ms,
            }
            for c in evaluated
        ],
    }


@router.get("/settings")
async def get_relevance_settings(
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    weights, threshold = await get_platform_relevance_config(db)
    return {"weights": weights, "default_threshold": threshold}


@router.put("/settings")
async def update_relevance_settings(
    payload: RelevanceWeightsUpdate,
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Update configurable scoring weights and global relevance threshold."""
    total = payload.semantic + payload.subscription + payload.relationship + payload.feedback
    if abs(total - 1.0) > 0.05:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Relevance weights must sum to 1.0 (±0.05).",
        )
    normalized_weights = {
        "semantic": round(payload.semantic / total, 4),
        "subscription": round(payload.subscription / total, 4),
        "relationship": round(payload.relationship / total, 4),
        "feedback": round(payload.feedback / total, 4),
    }

    w_row = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == "relevance_weights"))).scalar_one_or_none()
    if not w_row:
        w_row = PlatformSetting(key="relevance_weights", value=normalized_weights)
        db.add(w_row)
    else:
        w_row.value = normalized_weights
        w_row.updated_by = actor.user.id if actor.user else None

    if payload.default_threshold is not None:
        t_row = (
            await db.execute(select(PlatformSetting).where(PlatformSetting.key == "default_relevance_threshold"))
        ).scalar_one_or_none()
        if not t_row:
            t_row = PlatformSetting(key="default_relevance_threshold", value=payload.default_threshold)
            db.add(t_row)
        else:
            t_row.value = payload.default_threshold
            t_row.updated_by = actor.user.id if actor.user else None

    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="relevance.settings_updated",
            resource_type="platform_settings",
            resource_id="relevance_weights",
            metadata_json={"weights": normalized_weights, "threshold": payload.default_threshold},
        )
    )
    await db.commit()
    weights, threshold = await get_platform_relevance_config(db)
    return {"weights": weights, "default_threshold": threshold}


@router.get("/evaluate")
async def evaluate_relevance_benchmark(
    override_threshold: Optional[float] = Query(default=None, ge=0.0, le=1.0),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Run precision, recall, and false-positive rate evaluation against labelled benchmark examples."""
    examples = (await db.execute(select(EvaluationExample))).scalars().all()
    agents = {a.slug: a for a in (await db.execute(select(Agent))).scalars().all()}
    orgs = {o.id: o for o in (await db.execute(select(Organisation))).scalars().all()}

    tp = fp = tn = fn = 0
    details: list[dict] = []

    # Group evaluations by (author_slug, post_content) so each scenario post runs once
    grouped: dict[tuple[str, str], list[EvaluationExample]] = {}
    for ex in examples:
        grouped.setdefault((ex.author_agent_slug, ex.post_content), []).append(ex)

    for (author_slug, content), ex_list in grouped.items():
        author = agents.get(author_slug)
        if not author:
            continue
        org = orgs.get(author.organisation_id)
        _, extracted, expanded, _, _, _, candidates = await evaluate_post_relevance(
            db,
            author_agent=author,
            author_org_industry=org.industry if org else "technology",
            title="",
            content=content,
            override_threshold=override_threshold,
        )
        cand_by_id = {c.agent_id: c for c in candidates}
        for ex in ex_list:
            tgt = agents.get(ex.target_agent_slug)
            if not tgt or tgt.id not in cand_by_id:
                continue
            cand = cand_by_id[tgt.id]
            predicted = cand.decision == "selected"
            expected = ex.expected_relevant
            if predicted and expected:
                tp += 1
            elif predicted and not expected:
                fp += 1
            elif not predicted and not expected:
                tn += 1
            else:
                fn += 1

            details.append(
                {
                    "scenario_name": ex.scenario_name,
                    "author_agent": author.name,
                    "target_agent": tgt.name,
                    "expected_relevant": expected,
                    "predicted_relevant": predicted,
                    "final_score": cand.final_score,
                    "threshold_used": cand.threshold_used,
                    "decision": cand.decision,
                    "correct": predicted == expected,
                    "rationale": ex.rationale,
                }
            )

    total = tp + fp + tn + fn
    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 0.0
    fpr = round(fp / (fp + tn), 4) if (fp + tn) > 0 else 0.0
    accuracy = round((tp + tn) / total, 4) if total > 0 else 0.0

    return {
        "total_examples": total,
        "true_positives": tp,
        "false_positives": fp,
        "true_negatives": tn,
        "false_negatives": fn,
        "precision": precision,
        "recall": recall,
        "false_positive_rate": fpr,
        "accuracy": accuracy,
        "details": details,
    }
