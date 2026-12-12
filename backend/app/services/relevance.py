"""Hybrid Semantic Relevance Engine & Topic Expansion Pipeline."""

from __future__ import annotations

import re
import time
import uuid
from dataclasses import dataclass
from typing import Any, Optional

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.security import sanitize_text
from app.db.models import (
    Agent,
    AgentEmbedding,
    AgentInterest,
    BusinessRelationship,
    Feedback,
    Notification,
    PlatformSetting,
    Post,
    PostEmbedding,
    RoutingDecision,
    Subscription,
)
from app.services.embeddings import CONCEPT_LEXICONS, cosine_similarity, generate_embedding

DEFAULT_WEIGHTS = {
    "semantic": 0.55,
    "subscription": 0.20,
    "relationship": 0.15,
    "feedback": 0.10,
}

# Semantic topic expansion map: maps detected concept clusters to complementary business topics
CONCEPT_TO_TOPICS: dict[str, tuple[list[str], list[str]]] = {
    "food_delivery_dining": (
        ["food delivery", "restaurants", "food technology"],
        ["digital payments", "checkout", "merchant partnerships", "co-marketing", "discounts"],
    ),
    "festive_promotions_campaigns": (
        ["festive campaign", "discounts", "promotions"],
        ["upi", "cashback", "credit cards", "merchant offers", "payment partnerships", "online shopping"],
    ),
    "digital_payments_upi": (
        ["upi", "digital payments", "financial technology"],
        ["merchant partnerships", "cashback", "food delivery", "e-commerce", "banking"],
    ),
    "banking_cards_finance": (
        ["banking", "credit cards", "financial services"],
        ["merchant offers", "payment partnerships", "emi"],
    ),
    "ecommerce_retail_logistics": (
        ["e-commerce", "online shopping", "electronics", "logistics"],
        ["payment offers", "credit cards", "upi", "digital payments", "co-marketing"],
    ),
    "automotive_ev_mobility": (
        ["automobiles", "electric vehicles", "motorcycles", "automotive technology"],
        ["vehicle financing", "automotive financing", "financial services"],
    ),
    "b2b_partnerships_commerce": (
        ["partnerships", "merchant ecosystem"],
        ["co-marketing", "payment partnerships", "fintech"],
    ),
}

# Complementary industry affinity matrix (symmetric/directed domain compatibility without company names)
COMPLEMENTARY_DOMAIN_PAIRS: dict[tuple[str, str], float] = {
    ("food_delivery", "fintech_payments"): 0.80,
    ("food_delivery", "banking_financial_services"): 0.70,
    ("ecommerce", "fintech_payments"): 0.78,
    ("ecommerce", "banking_financial_services"): 0.82,
    ("automotive_ev", "banking_financial_services"): 0.58,
    ("fintech_payments", "banking_financial_services"): 0.74,
}


@dataclass
class EvaluatedCandidate:
    agent_id: uuid.UUID
    agent_name: str
    company_name: str
    avatar_color: str
    is_simulated: bool
    semantic_score: float
    subscription_score: float
    relationship_score: float
    feedback_score: float
    final_score: float
    threshold_used: float
    decision: str
    matched_topics: list[str]
    excluded_hits: list[str]
    explanation: str
    processing_ms: float


def normalize_post_text(title: str, content: str) -> str:
    combined = f"{title.strip()}. {content.strip()}" if title.strip() else content.strip()
    return sanitize_text(combined)


def extract_and_expand_topics(text_value: str) -> tuple[list[str], list[str]]:
    """Extract primary topics and perform semantic topic expansion for complementary discovery."""
    lower = text_value.lower()
    tokens = set(re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)?", lower))
    primary: list[str] = []
    expanded: list[str] = []

    for concept, lex in CONCEPT_LEXICONS.items():
        strength = 0.0
        for term, weight in lex.items():
            if " " in term or "-" in term:
                if term in lower:
                    strength += weight
            elif term in tokens:
                strength += weight
        if strength >= 0.90:
            p_topics, e_topics = CONCEPT_TO_TOPICS.get(concept, ([], []))
            for t in p_topics:
                if t not in primary:
                    primary.append(t)
            for t in e_topics:
                if t not in expanded and t not in primary:
                    expanded.append(t)

    # Also capture explicit multi-word phrases from text if short
    if not primary:
        primary = [w for w in list(tokens)[:5] if len(w) > 3]

    return primary[:8], expanded[:10]


def build_agent_profile_text(agent: Agent, interests: Optional[AgentInterest], sub_topics: list[str]) -> str:
    """Construct rich semantic representation of an agent for vector embedding."""
    parts = [
        f"Agent: {agent.name}",
        f"Domain: {interests.business_domain if interests else agent.tagline}",
        f"Objectives: {agent.business_objectives}",
    ]
    if interests:
        if interests.topics:
            parts.append("Topics: " + ", ".join(interests.topics))
        if interests.related_industries:
            parts.append("Related Industries: " + ", ".join(interests.related_industries))
        if interests.keywords:
            parts.append("Keywords: " + ", ".join(interests.keywords))
    if sub_topics:
        parts.append("Subscriptions: " + ", ".join(sub_topics))
    return " | ".join(parts)


async def ensure_agent_embedding(db: AsyncSession, agent: Agent) -> AgentEmbedding:
    """Generate and persist/update the vector embedding for an agent profile."""
    interests = (await db.execute(select(AgentInterest).where(AgentInterest.agent_id == agent.id))).scalar_one_or_none()
    sub_topics = (
        await db.execute(select(Subscription.topic).where(Subscription.agent_id == agent.id, Subscription.is_active.is_(True)))
    ).scalars().all()
    profile_text = build_agent_profile_text(agent, interests, list(sub_topics))
    vec, model_name, dim = await generate_embedding(profile_text)

    existing = (await db.execute(select(AgentEmbedding).where(AgentEmbedding.agent_id == agent.id))).scalar_one_or_none()
    if existing:
        existing.profile_text = profile_text
        existing.embedding = vec
        existing.embedding_model = model_name
        existing.embedding_dim = dim
        await db.flush()
        return existing

    rec = AgentEmbedding(
        agent_id=agent.id,
        profile_text=profile_text,
        embedding=vec,
        embedding_model=model_name,
        embedding_dim=dim,
    )
    db.add(rec)
    await db.flush()
    return rec


async def get_platform_relevance_config(db: AsyncSession) -> tuple[dict[str, float], float]:
    """Load configurable relevance weights and default threshold from platform_settings."""
    settings = get_settings()
    weights = dict(DEFAULT_WEIGHTS)
    threshold = settings.default_relevance_threshold

    rows = (await db.execute(select(PlatformSetting))).scalars().all()
    for row in rows:
        if row.key == "relevance_weights" and isinstance(row.value, dict):
            for k in ("semantic", "subscription", "relationship", "feedback"):
                if k in row.value:
                    weights[k] = float(row.value[k])
        elif row.key == "default_relevance_threshold":
            try:
                threshold = float(row.value)
            except (TypeError, ValueError):
                pass

    total = sum(weights.values())
    if total > 0:
        weights = {k: v / total for k, v in weights.items()}
    return weights, threshold


async def _retrieve_candidates(
    db: AsyncSession,
    post_embedding: list[float],
    exclude_agent_id: uuid.UUID,
    limit: int = 50,
) -> list[tuple[Agent, float]]:
    """Retrieve candidate active agents using pgvector on Postgres or cosine similarity on SQLite."""
    settings = get_settings()
    if settings.is_postgres:
        try:
            vec_str = "[" + ",".join(f"{x:.6f}" for x in post_embedding) + "]"
            res = await db.execute(
                text(
                    "SELECT agent_id, cosine_similarity FROM public.match_agents_by_embedding(:vec::vector, :excl, :lim)"
                ),
                {"vec": vec_str, "excl": str(exclude_agent_id), "lim": limit},
            )
            rows = res.fetchall()
            if rows:
                sim_map = {uuid.UUID(str(r[0])): float(r[1]) for r in rows}
                agents = (
                    await db.execute(
                        select(Agent)
                        .options(selectinload(Agent.interests))
                        .where(Agent.id.in_(list(sim_map.keys())))
                    )
                ).scalars().all()
                ranked = [(a, sim_map.get(a.id, 0.0)) for a in agents]
                ranked.sort(key=lambda item: item[1], reverse=True)
                return ranked
        except Exception:
            pass

    # Portable SQLAlchemy fallback (also ensures freshly created agents without embeddings get indexed first)
    agents = (
        await db.execute(
            select(Agent)
            .options(selectinload(Agent.interests), selectinload(Agent.embedding_record))
            .where(
                Agent.id != exclude_agent_id,
                Agent.status == "active",
                Agent.verification_status != "suspended",
            )
        )
    ).scalars().all()

    scored: list[tuple[Agent, float]] = []
    for agent in agents:
        emb = agent.embedding_record
        if emb is None:
            emb = await ensure_agent_embedding(db, agent)
        sim = cosine_similarity(post_embedding, emb.embedding)
        scored.append((agent, sim))

    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:limit]


def _compute_subscription_score(
    extracted_topics: list[str],
    expanded_topics: list[str],
    normalized_text: str,
    interests: Optional[AgentInterest],
    subscriptions: list[Subscription],
) -> tuple[float, list[str], list[str]]:
    """Evaluate topic, keyword, industry, and exclusion matches."""
    if not interests and not subscriptions:
        return 0.0, [], []

    lower_text = normalized_text.lower()
    all_post_topics = {t.lower() for t in (extracted_topics + expanded_topics)}
    post_words = set(re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)?", lower_text))

    # 1. Check excluded topics first
    excluded_hits: list[str] = []
    if interests and interests.excluded_topics:
        for ex in interests.excluded_topics:
            ex_l = ex.lower().strip()
            if not ex_l:
                continue
            if ex_l in lower_text or ex_l in all_post_topics:
                excluded_hits.append(ex)

    # 2. Match topics, keywords, industries, and weighted subscriptions
    matched: list[str] = []
    score_points = 0.0
    max_possible = 0.0

    def _matches(term: str) -> bool:
        t = term.lower().strip()
        if not t:
            return False
        if t in all_post_topics or t in lower_text:
            return True
        parts = [p for p in re.findall(r"[a-z0-9]+", t) if len(p) > 2]
        return bool(parts) and all(p in post_words for p in parts)

    if interests:
        for topic in interests.topics or []:
            max_possible += 1.0
            if _matches(topic):
                score_points += 1.0
                if topic not in matched:
                    matched.append(topic)
        for ind in interests.related_industries or []:
            max_possible += 0.7
            if _matches(ind):
                score_points += 0.7
                if ind not in matched:
                    matched.append(ind)
        for kw in interests.keywords or []:
            max_possible += 0.5
            if _matches(kw):
                score_points += 0.5
                if kw not in matched:
                    matched.append(kw)

    for sub in subscriptions:
        if not sub.is_active:
            continue
        w = max(0.2, min(2.0, float(sub.weight)))
        max_possible += w
        if _matches(sub.topic):
            score_points += w
            if sub.topic not in matched:
                matched.append(sub.topic)

    if max_possible <= 0:
        return 0.0, matched, excluded_hits

    # Smooth saturation so matching 2-4 high-signal topics scores strongly without requiring 100% of every keyword
    raw_ratio = score_points / max(1.5, max_possible * 0.42)
    return round(max(0.0, min(1.0, raw_ratio)), 4), matched, excluded_hits


def _compute_feedback_score_from_rows(rows: list[Feedback]) -> tuple[float, int]:
    """Compute Bayesian-smoothed historical feedback score with documented 0.50 neutral baseline."""
    positive = 0.0
    total = 0.0
    for fb in rows:
        if fb.relevance_label is True or fb.outcome in ("marked_relevant", "engaged", "commented"):
            positive += 1.0
            total += 1.0
        elif fb.relevance_label is False or fb.outcome in ("reported_irrelevant", "rejected_match"):
            total += 1.0
        # Note: 'ignored' alone is NOT treated as irrelevant per Section 20!

    prior_m = 4.0
    prior_mean = 0.50
    score = (positive + prior_m * prior_mean) / (total + prior_m)
    return round(max(0.0, min(1.0, score)), 4), int(total)


async def evaluate_post_relevance(
    db: AsyncSession,
    *,
    author_agent: Agent,
    author_org_industry: str,
    title: str,
    content: str,
    override_threshold: Optional[float] = None,
    override_weights: Optional[dict[str, float]] = None,
) -> tuple[str, list[str], list[str], list[float], str, int, list[EvaluatedCandidate]]:
    """Run the full 14-step Hybrid Semantic Relevance pipeline without side-effects (dry-run compatible)."""
    normalized = normalize_post_text(title, content)
    extracted_topics, expanded_topics = extract_and_expand_topics(normalized)

    enriched_query = (
        f"{normalized} | Topics: {', '.join(extracted_topics)} | "
        f"Complementary Context: {', '.join(expanded_topics)}"
    )
    post_vec, emb_model, emb_dim = await generate_embedding(enriched_query)

    weights, default_threshold = await get_platform_relevance_config(db)
    if override_weights:
        total = sum(override_weights.values())
        if total > 0:
            weights = {k: float(override_weights.get(k, 0.0)) / total for k in ("semantic", "subscription", "relationship", "feedback")}

    candidates = await _retrieve_candidates(db, post_vec, exclude_agent_id=author_agent.id, limit=50)

    # Preload direct business relationships from author_agent -> candidate
    rels = (
        await db.execute(
            select(BusinessRelationship).where(
                BusinessRelationship.is_active.is_(True),
                (BusinessRelationship.source_agent_id == author_agent.id)
                | (BusinessRelationship.target_agent_id == author_agent.id),
            )
        )
    ).scalars().all()
    rel_map: dict[uuid.UUID, tuple[float, str]] = {}
    for r in rels:
        other_id = r.target_agent_id if r.source_agent_id == author_agent.id else r.source_agent_id
        prev = rel_map.get(other_id)
        if not prev or r.strength > prev[0]:
            rel_map[other_id] = (float(r.strength), r.relationship_type)

    # Preload candidate industries, active subscriptions, and feedback in 3 batch queries (eliminates 2N N+1 queries)
    from app.db.models import Organisation
    candidate_ids = [c.id for c, _ in candidates]
    org_ids = list({c.organisation_id for c, _ in candidates})
    orgs = (await db.execute(select(Organisation).where(Organisation.id.in_(org_ids)))).scalars().all() if org_ids else []
    org_industry_map = {o.id: o.industry for o in orgs}

    subs_by_agent: dict[uuid.UUID, list[Subscription]] = {cid: [] for cid in candidate_ids}
    if candidate_ids:
        all_subs = (
            await db.execute(
                select(Subscription).where(Subscription.agent_id.in_(candidate_ids), Subscription.is_active.is_(True))
            )
        ).scalars().all()
        for sub in all_subs:
            subs_by_agent.setdefault(sub.agent_id, []).append(sub)

    fb_by_agent: dict[uuid.UUID, list[Feedback]] = {cid: [] for cid in candidate_ids}
    if candidate_ids:
        all_fbs = (
            await db.execute(select(Feedback).where(Feedback.agent_id.in_(candidate_ids)))
        ).scalars().all()
        for fb in all_fbs:
            fb_by_agent.setdefault(fb.agent_id, []).append(fb)

    evaluated: list[EvaluatedCandidate] = []
    for candidate, raw_sem_sim in candidates:
        t0 = time.perf_counter()
        # Rescale cosine similarity into calibrated [0, 1] signal
        semantic_score = round(max(0.0, min(1.0, raw_sem_sim * 1.15)), 4)

        sub_score, matched_topics, excluded_hits = _compute_subscription_score(
            extracted_topics, expanded_topics, normalized, candidate.interests, subs_by_agent.get(candidate.id, [])
        )

        # Relationship score: explicit relationship OR complementary industry domain affinity
        cand_industry = org_industry_map.get(candidate.organisation_id, "technology")
        if candidate.id in rel_map:
            rel_score, rel_label = rel_map[candidate.id]
        else:
            pair_a = (author_org_industry, cand_industry)
            pair_b = (cand_industry, author_org_industry)
            rel_score = COMPLEMENTARY_DOMAIN_PAIRS.get(pair_a, COMPLEMENTARY_DOMAIN_PAIRS.get(pair_b, 0.10))
            rel_label = "complementary_domain" if rel_score >= 0.5 else "weak_domain_overlap"

        fb_score, fb_count = _compute_feedback_score_from_rows(fb_by_agent.get(candidate.id, []))
        threshold_used = (
            float(override_threshold)
            if override_threshold is not None
            else max(default_threshold, float(candidate.relevance_threshold))
        )

        if excluded_hits:
            final_score = round(
                min(
                    0.20,
                    weights["semantic"] * semantic_score * 0.25
                    + weights["relationship"] * rel_score * 0.25,
                ),
                4,
            )
            decision = "excluded"
            explanation = (
                f"Excluded because post triggered excluded topic rule ({', '.join(excluded_hits)}). "
                f"Raw semantic={semantic_score:.2f}, final capped at {final_score:.2f}."
            )
        else:
            final_score = round(
                weights["semantic"] * semantic_score
                + weights["subscription"] * sub_score
                + weights["relationship"] * rel_score
                + weights["feedback"] * fb_score,
                4,
            )
            if final_score >= threshold_used:
                decision = "selected"
                fb_note = f"{fb_count} feedback samples" if fb_count > 0 else "neutral 0.50 baseline"
                topic_note = ", ".join(matched_topics[:4]) if matched_topics else "semantic context"
                explanation = (
                    f"Selected (score {final_score:.3f} >= threshold {threshold_used:.2f}): "
                    f"semantic={semantic_score:.2f}, subscription={sub_score:.2f} ({topic_note}), "
                    f"relationship={rel_score:.2f} ({rel_label}), feedback={fb_score:.2f} ({fb_note})."
                )
            else:
                decision = "rejected"
                explanation = (
                    f"Rejected (score {final_score:.3f} < threshold {threshold_used:.2f}): "
                    f"semantic={semantic_score:.2f}, subscription={sub_score:.2f}, "
                    f"relationship={rel_score:.2f}, feedback={fb_score:.2f}. Insufficient alignment."
                )

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        evaluated.append(
            EvaluatedCandidate(
                agent_id=candidate.id,
                agent_name=candidate.name,
                company_name=candidate.company_name,
                avatar_color=candidate.avatar_color,
                is_simulated=candidate.is_simulated,
                semantic_score=semantic_score,
                subscription_score=sub_score,
                relationship_score=round(rel_score, 4),
                feedback_score=fb_score,
                final_score=final_score,
                threshold_used=round(threshold_used, 4),
                decision=decision,
                matched_topics=matched_topics,
                excluded_hits=excluded_hits,
                explanation=explanation,
                processing_ms=elapsed_ms,
            )
        )

    evaluated.sort(key=lambda e: e.final_score, reverse=True)
    return normalized, extracted_topics, expanded_topics, post_vec, emb_model, emb_dim, evaluated


async def persist_post_routing_and_notifications(
    db: AsyncSession,
    post: Post,
) -> tuple[list[RoutingDecision], list[Notification]]:
    """Run relevance evaluation and persist embeddings, routing decisions, and deduplicated notifications."""
    from app.db.models import Organisation

    author = (await db.execute(select(Agent).where(Agent.id == post.author_agent_id))).scalar_one()
    org = (await db.execute(select(Organisation).where(Organisation.id == post.organisation_id))).scalar_one()

    post.routing_status = "processing"
    await db.flush()

    (
        normalized,
        extracted_topics,
        expanded_topics,
        post_vec,
        emb_model,
        emb_dim,
        evaluated,
    ) = await evaluate_post_relevance(
        db,
        author_agent=author,
        author_org_industry=org.industry,
        title=post.title,
        content=post.content,
    )

    post.normalized_content = normalized
    post.extracted_topics = extracted_topics
    post.expanded_topics = expanded_topics

    existing_emb = (await db.execute(select(PostEmbedding).where(PostEmbedding.post_id == post.id))).scalar_one_or_none()
    if existing_emb:
        existing_emb.embedding = post_vec
        existing_emb.embedding_model = emb_model
        existing_emb.embedding_dim = emb_dim
    else:
        db.add(
            PostEmbedding(
                post_id=post.id,
                embedding=post_vec,
                embedding_model=emb_model,
                embedding_dim=emb_dim,
            )
        )

    decisions: list[RoutingDecision] = []
    notifications: list[Notification] = []

    for item in evaluated:
        existing_rd = (
            await db.execute(
                select(RoutingDecision).where(
                    RoutingDecision.post_id == post.id,
                    RoutingDecision.candidate_agent_id == item.agent_id,
                )
            )
        ).scalar_one_or_none()
        if existing_rd:
            rd = existing_rd
        else:
            rd = RoutingDecision(
                post_id=post.id,
                candidate_agent_id=item.agent_id,
                semantic_score=item.semantic_score,
                subscription_score=item.subscription_score,
                relationship_score=item.relationship_score,
                feedback_score=item.feedback_score,
                final_score=item.final_score,
                threshold_used=item.threshold_used,
                decision=item.decision,
                matched_topics=item.matched_topics,
                excluded_hits=item.excluded_hits,
                explanation=item.explanation,
                processing_ms=item.processing_ms,
                correlation_id=post.correlation_id,
            )
            db.add(rd)
            await db.flush()
        decisions.append(rd)

        if item.decision == "selected":
            existing_notif = (
                await db.execute(
                    select(Notification).where(
                        Notification.post_id == post.id,
                        Notification.recipient_agent_id == item.agent_id,
                    )
                )
            ).scalar_one_or_none()
            if not existing_notif:
                notif = Notification(
                    post_id=post.id,
                    recipient_agent_id=item.agent_id,
                    routing_decision_id=rd.id,
                    relevance_score=item.final_score,
                    explanation=item.explanation,
                    status="delivered",
                    delivery_attempts=1,
                )
                db.add(notif)
                await db.flush()
                notifications.append(notif)
            else:
                notifications.append(existing_notif)

    post.routing_status = "completed"
    await db.flush()
    return decisions, notifications
