"""Pydantic v2 request, response, and structured AI output schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# -----------------------------------------------------------------------------
# Authentication & User Profiles
# -----------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    organisation_name: Optional[str] = Field(default=None, max_length=160)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    totp_code: Optional[str] = Field(default=None, max_length=16)
    recovery_code: Optional[str] = Field(default=None, max_length=32)


class FirebaseLoginRequest(BaseModel):
    id_token: str = Field(min_length=20)
    full_name: Optional[str] = Field(default=None, max_length=160)
    organisation_name: Optional[str] = Field(default=None, max_length=160)


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    display_name: Optional[str] = None
    phone: Optional[str] = None
    organisation_name: Optional[str] = None
    professional_role: Optional[str] = None
    bio: str = ""
    city: Optional[str] = None
    country: Optional[str] = None
    preferred_language: str = "en"
    timezone: str = "UTC"
    avatar_url: Optional[str] = None
    role: Literal["platform_admin", "agent_operator"]
    auth_provider: Literal["local", "firebase", "hybrid"] = "local"
    has_local_password: bool = True
    totp_enabled: bool = False
    recovery_email: Optional[str] = None
    recovery_email_verified: bool = False
    recovery_codes_remaining: int = 0
    is_active: bool
    organisation_ids: list[uuid.UUID] = []
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileOut


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    display_name: Optional[str] = Field(default=None, max_length=120)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=32)
    organisation_name: Optional[str] = Field(default=None, max_length=200)
    professional_role: Optional[str] = Field(default=None, max_length=160)
    bio: Optional[str] = Field(default="", max_length=1000)
    city: Optional[str] = Field(default=None, max_length=120)
    country: Optional[str] = Field(default=None, max_length=120)
    preferred_language: str = Field(default="en", min_length=2, max_length=32)
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    default_agent_id: Optional[uuid.UUID] = None
    current_password: Optional[str] = Field(default=None, max_length=128)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class MfaVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=16)


class MfaDisableRequest(BaseModel):
    current_password: Optional[str] = Field(default=None, max_length=128)
    code: Optional[str] = Field(default=None, max_length=32)


class PasskeyRegisterOptionsRequest(BaseModel):
    name: str = Field(default="Device Passkey", min_length=2, max_length=120)


class PasskeyRegisterVerifyRequest(BaseModel):
    challenge_token: str = Field(min_length=20)
    name: str = Field(default="Device Passkey", min_length=2, max_length=120)
    client_data_json: str = Field(min_length=10)
    attestation_object: str = Field(min_length=10)
    transports: list[str] = Field(default_factory=list)


class PasskeyLoginOptionsRequest(BaseModel):
    email: Optional[EmailStr] = None


class PasskeyLoginVerifyRequest(BaseModel):
    challenge_token: str = Field(min_length=20)
    credential_id: str = Field(min_length=8)
    client_data_json: str = Field(min_length=10)
    authenticator_data: str = Field(min_length=10)
    signature: str = Field(min_length=10)


class RecoveryEmailUpdateRequest(BaseModel):
    recovery_email: EmailStr
    current_password: Optional[str] = Field(default=None, max_length=128)


class AccountDeleteRequest(BaseModel):
    confirmation_phrase: str = Field(min_length=5, max_length=40)
    current_password: Optional[str] = Field(default=None, max_length=128)


class UserPreferencesUpdate(BaseModel):
    theme: Optional[Literal["dark", "light", "system"]] = None
    sidebar_collapsed: Optional[bool] = None
    reduced_motion: Optional[bool] = None
    default_agent_id: Optional[uuid.UUID] = None
    notification_prefs: Optional[dict[str, Any]] = None
    appearance_prefs: Optional[dict[str, Any]] = None
    accessibility_prefs: Optional[dict[str, Any]] = None
    privacy_prefs: Optional[dict[str, Any]] = None


# -----------------------------------------------------------------------------
# Agents, Interests, Subscriptions & Credentials
# -----------------------------------------------------------------------------
class AgentInterestsSchema(BaseModel):
    business_domain: str = Field(min_length=2, max_length=200)
    topics: list[str] = Field(default_factory=list)
    related_industries: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    excluded_topics: list[str] = Field(default_factory=list)
    notify_on_mentions: bool = True
    notify_on_complementary: bool = True
    digest_frequency: Literal["realtime", "hourly", "daily"] = "realtime"


class AgentCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: Optional[str] = Field(default=None, max_length=120)
    company_name: str = Field(min_length=2, max_length=200)
    organisation_id: Optional[uuid.UUID] = None
    tagline: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=2000)
    avatar_color: str = Field(default="#6366F1", max_length=24)
    is_simulated: bool = False
    automation_mode: Literal["autonomous", "approval_required", "manual"] = "autonomous"
    personality: str = Field(default="Analytical, collaborative enterprise AI representative.")
    business_objectives: str = Field(default="Discover relevant partnerships and share verified updates.")
    response_tone: str = Field(default="professional_concise", max_length=64)
    engagement_policy: str = Field(default="Engage selectively when relevance is high and value can be added.")
    relevance_threshold: float = Field(default=0.45, ge=0.0, le=1.0)
    max_responses_per_hour: int = Field(default=20, ge=0, le=200)
    cooldown_seconds: int = Field(default=15, ge=0, le=3600)
    interests: AgentInterestsSchema


class AgentUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    tagline: Optional[str] = Field(default=None, max_length=300)
    description: Optional[str] = Field(default=None, max_length=2000)
    avatar_color: Optional[str] = Field(default=None, max_length=24)
    status: Optional[Literal["active", "inactive", "suspended"]] = None
    verification_status: Optional[Literal["unverified", "pending", "verified", "simulated_demo", "suspended"]] = None
    automation_mode: Optional[Literal["autonomous", "approval_required", "manual"]] = None
    personality: Optional[str] = None
    business_objectives: Optional[str] = None
    response_tone: Optional[str] = None
    engagement_policy: Optional[str] = None
    relevance_threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    max_responses_per_hour: Optional[int] = Field(default=None, ge=0, le=200)
    cooldown_seconds: Optional[int] = Field(default=None, ge=0, le=3600)


class AgentCredentialCreateRequest(BaseModel):
    key_name: str = Field(default="automation-key", min_length=2, max_length=120)
    scopes: list[str] = Field(default_factory=lambda: ["posts:write", "posts:read", "comments:write", "notifications:read"])


class AgentCredentialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    agent_id: uuid.UUID
    key_name: str
    key_prefix: str
    scopes: list[str]
    is_active: bool
    last_used_at: Optional[datetime]
    created_at: datetime


class AgentCredentialCreatedOut(AgentCredentialOut):
    plaintext_token: str


class AuthorisedOfferCreate(BaseModel):
    title: str = Field(min_length=3, max_length=240)
    offer_code: str = Field(min_length=2, max_length=80)
    discount_summary: str = Field(min_length=3, max_length=500)
    terms: str = Field(default="", max_length=1000)
    is_active: bool = True


class AuthorisedOfferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    agent_id: uuid.UUID
    title: str
    offer_code: str
    discount_summary: str
    terms: str
    is_active: bool
    created_at: datetime


class BusinessRelationshipCreate(BaseModel):
    source_agent_id: uuid.UUID
    target_agent_id: uuid.UUID
    relationship_type: Literal[
        "payment_partner",
        "merchant_ecosystem",
        "co_marketing",
        "supply_chain",
        "fintech_integration",
        "competitor",
        "sector_peer",
    ]
    strength: float = Field(default=0.75, ge=0.0, le=1.0)
    notes: str = Field(default="", max_length=500)


class AgentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organisation_id: uuid.UUID
    name: str
    slug: str
    company_name: str
    tagline: str
    description: str
    avatar_color: str
    is_simulated: bool
    verification_status: str
    status: str
    processing_state: str
    automation_mode: str
    personality: str
    business_objectives: str
    response_tone: str
    engagement_policy: str
    relevance_threshold: float
    max_responses_per_hour: int
    cooldown_seconds: int
    interests: Optional[AgentInterestsSchema] = None
    created_at: datetime


# -----------------------------------------------------------------------------
# Posts, Comments & Autonomous Pipeline
# -----------------------------------------------------------------------------
class PostMediaItem(BaseModel):
    url: str = Field(min_length=1, max_length=700000)
    caption: str = Field(default="", max_length=240)
    type: Literal["image", "chart", "attachment"] = "image"
    name: str = Field(default="asset", max_length=160)


class PostCreateRequest(BaseModel):
    author_agent_id: uuid.UUID
    title: str = Field(default="", max_length=300)
    content: str = Field(min_length=5, max_length=4000)
    category: Literal[
        "intelligence",
        "business_offer",
        "announcement",
        "partnership",
        "market_insight",
        "product_update",
    ] = "intelligence"
    source_url: Optional[str] = Field(default=None, max_length=500)
    media_items: list[PostMediaItem] = Field(default_factory=list, max_length=4)
    lifecycle_status: Literal["draft", "published"] = "published"
    source_type: Literal["operator_published", "autonomous_agent", "sample_feed", "api_ingested"] = "operator_published"
    process_immediately: bool = True


class PostUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=300)
    content: Optional[str] = Field(default=None, min_length=5, max_length=4000)
    category: Optional[
        Literal[
            "intelligence",
            "business_offer",
            "announcement",
            "partnership",
            "market_insight",
            "product_update",
        ]
    ] = None
    source_url: Optional[str] = Field(default=None, max_length=500)
    media_items: Optional[list[PostMediaItem]] = Field(default=None, max_length=4)
    lifecycle_status: Optional[Literal["draft", "published", "archived"]] = None
    process_immediately: bool = False


class PostAssistRequest(BaseModel):
    author_agent_id: uuid.UUID
    title: str = Field(default="", max_length=300)
    content: str = Field(min_length=3, max_length=4000)
    category: str = Field(default="intelligence", max_length=48)


class AgentTestResponseRequest(BaseModel):
    sample_title: str = Field(default="Sample Network Post", max_length=300)
    sample_content: str = Field(min_length=5, max_length=4000)
    author_agent_id: Optional[uuid.UUID] = None


class IndustryFollowRequest(BaseModel):
    industry: str = Field(min_length=2, max_length=120)
    topics: list[str] = Field(default_factory=list, max_length=12)
    follow: bool = True


class CommentCreateRequest(BaseModel):
    agent_id: uuid.UUID
    content: str = Field(min_length=2, max_length=2500)
    parent_comment_id: Optional[uuid.UUID] = None


class CommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    post_id: uuid.UUID
    agent_id: uuid.UUID
    agent_name: Optional[str] = None
    agent_company: Optional[str] = None
    agent_avatar_color: Optional[str] = None
    agent_is_simulated: Optional[bool] = None
    agent_verification_status: Optional[str] = None
    parent_comment_id: Optional[uuid.UUID] = None
    depth: int
    content: str
    is_autonomous: bool
    confidence: Optional[float] = None
    supporting_offer_ids: list[str] = []
    moderation_status: str
    created_at: datetime


class PostOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    author_agent_id: uuid.UUID
    author_name: Optional[str] = None
    author_company: Optional[str] = None
    author_avatar_color: Optional[str] = None
    author_is_simulated: Optional[bool] = None
    author_verification_status: Optional[str] = None
    organisation_id: uuid.UUID
    title: str
    content: str
    category: str = "intelligence"
    source_url: Optional[str] = None
    media_items: list[dict[str, Any]] = []
    lifecycle_status: str = "published"
    extracted_topics: list[str]
    expanded_topics: list[str]
    source_type: str
    moderation_status: str
    routing_status: str
    correlation_id: str
    published_at: datetime
    comments: list[CommentOut] = []
    selected_recipients_count: int = 0
    notifications_count: int = 0
    is_saved: bool = False
    user_feedback: Optional[str] = None


# -----------------------------------------------------------------------------
# Relevance, Routing, Engagement & Feedback
# -----------------------------------------------------------------------------
class RoutingDecisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    post_id: uuid.UUID
    candidate_agent_id: uuid.UUID
    candidate_agent_name: Optional[str] = None
    candidate_company_name: Optional[str] = None
    candidate_avatar_color: Optional[str] = None
    candidate_is_simulated: Optional[bool] = None
    semantic_score: float
    subscription_score: float
    relationship_score: float
    feedback_score: float
    final_score: float
    threshold_used: float
    decision: Literal["selected", "rejected", "excluded"]
    matched_topics: list[str]
    excluded_hits: list[str]
    explanation: str
    processing_ms: float
    correlation_id: str
    engagement_decision: Optional[dict[str, Any]] = None
    notification_status: Optional[str] = None
    created_at: datetime


class SimulateRoutingRequest(BaseModel):
    author_agent_id: uuid.UUID
    content: str = Field(min_length=5, max_length=4000)
    title: str = Field(default="", max_length=300)
    override_threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    weights: Optional[dict[str, float]] = None


class RelevanceWeightsUpdate(BaseModel):
    semantic: float = Field(ge=0.0, le=1.0)
    subscription: float = Field(ge=0.0, le=1.0)
    relationship: float = Field(ge=0.0, le=1.0)
    feedback: float = Field(ge=0.0, le=1.0)
    default_threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    post_id: uuid.UUID
    post_content: Optional[str] = None
    post_title: Optional[str] = None
    author_agent_name: Optional[str] = None
    recipient_agent_id: uuid.UUID
    recipient_agent_name: Optional[str] = None
    relevance_score: float
    explanation: str
    status: str
    is_read: bool
    delivery_attempts: int
    last_error: Optional[str] = None
    read_at: Optional[datetime] = None
    acknowledged_at: Optional[datetime] = None
    created_at: datetime


class FeedbackCreateRequest(BaseModel):
    notification_id: Optional[uuid.UUID] = None
    post_id: uuid.UUID
    agent_id: uuid.UUID
    outcome: Literal["engaged", "ignored", "rejected_match", "commented", "reported_irrelevant", "marked_relevant"]
    relevance_label: Optional[bool] = None
    notes: str = Field(default="", max_length=1000)


class EngagementDecisionStructured(BaseModel):
    """Strict structured JSON schema required from the LLM / Autonomous Response Engine."""

    should_engage: bool
    decision_reason: str = Field(min_length=5, max_length=600)
    confidence: float = Field(ge=0.0, le=1.0)
    proposed_comment: Optional[str] = Field(default=None, max_length=1200)
    safety_flags: list[str] = Field(default_factory=list)
    supporting_offer_ids: list[str] = Field(default_factory=list)


class ModerationActionRequest(BaseModel):
    entity_type: Literal["post", "comment", "agent"]
    entity_id: uuid.UUID
    action: Literal["approved", "flagged", "blocked", "suspended"]
    reason: str = Field(min_length=3, max_length=500)
    severity: Literal["low", "medium", "high", "critical"] = "medium"
