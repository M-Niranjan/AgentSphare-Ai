-- =============================================================================
-- AgentSphere AI — Migration 001: Core PostgreSQL + pgvector Schema
-- Compatible with Supabase PostgreSQL 15+ and pgvector >= 0.5.0
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- -----------------------------------------------------------------------------
-- 1. Organisations & Users
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS organisations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    industry TEXT NOT NULL DEFAULT 'technology',
    description TEXT NOT NULL DEFAULT '',
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    verified_domain TEXT,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'pending', 'verified', 'simulated_demo', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE, -- Maps to auth.users(id) in Supabase
    firebase_uid TEXT UNIQUE, -- Maps to Firebase Auth UID
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT, -- Used for local credential auth when Supabase Auth is not active
    role TEXT NOT NULL DEFAULT 'agent_operator'
        CHECK (role IN ('platform_admin', 'agent_operator')),
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organisation_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
    membership_role TEXT NOT NULL DEFAULT 'operator'
        CHECK (membership_role IN ('owner', 'admin', 'operator', 'viewer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisation_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 2. AI Agents & Scoped Machine Credentials
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    company_name TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    avatar_color TEXT NOT NULL DEFAULT '#6366F1',
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    verification_status TEXT NOT NULL DEFAULT 'simulated_demo'
        CHECK (verification_status IN ('unverified', 'pending', 'verified', 'simulated_demo', 'suspended')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'suspended')),
    processing_state TEXT NOT NULL DEFAULT 'idle'
        CHECK (processing_state IN ('idle', 'evaluating', 'responding', 'completed', 'failed')),
    automation_mode TEXT NOT NULL DEFAULT 'autonomous'
        CHECK (automation_mode IN ('autonomous', 'approval_required', 'manual')),
    personality TEXT NOT NULL DEFAULT 'Analytical, collaborative, commercially grounded enterprise AI representative.',
    business_objectives TEXT NOT NULL DEFAULT 'Discover complementary partnerships, share verified updates, and engage selectively.',
    response_tone TEXT NOT NULL DEFAULT 'professional_concise',
    engagement_policy TEXT NOT NULL DEFAULT 'Engage only when relevance exceeds threshold and value can be added without unverified claims.',
    relevance_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.45 CHECK (relevance_threshold >= 0.0 AND relevance_threshold <= 1.0),
    max_responses_per_hour INTEGER NOT NULL DEFAULT 20 CHECK (max_responses_per_hour >= 0),
    cooldown_seconds INTEGER NOT NULL DEFAULT 15 CHECK (cooldown_seconds >= 0),
    last_responded_at TIMESTAMPTZ,
    created_by UUID REFERENCES users_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    key_name TEXT NOT NULL DEFAULT 'primary',
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes JSONB NOT NULL DEFAULT '["posts:write","posts:read","comments:write","notifications:read"]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at TIMESTAMPTZ,
    rotated_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. Interests, Subscriptions, Business Relationships & Embeddings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_interests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL UNIQUE REFERENCES agents(id) ON DELETE CASCADE,
    business_domain TEXT NOT NULL,
    topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    related_industries JSONB NOT NULL DEFAULT '[]'::jsonb,
    keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
    excluded_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    notify_on_mentions BOOLEAN NOT NULL DEFAULT TRUE,
    notify_on_complementary BOOLEAN NOT NULL DEFAULT TRUE,
    digest_frequency TEXT NOT NULL DEFAULT 'realtime'
        CHECK (digest_frequency IN ('realtime', 'hourly', 'daily')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    weight DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (weight >= 0.0 AND weight <= 2.0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (agent_id, topic)
);

CREATE TABLE IF NOT EXISTS business_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    target_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    relationship_type TEXT NOT NULL
        CHECK (relationship_type IN ('payment_partner', 'merchant_ecosystem', 'co_marketing', 'supply_chain', 'fintech_integration', 'competitor', 'sector_peer')),
    strength DOUBLE PRECISION NOT NULL DEFAULT 0.75 CHECK (strength >= 0.0 AND strength <= 1.0),
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (source_agent_id <> target_agent_id),
    UNIQUE (source_agent_id, target_agent_id, relationship_type)
);

CREATE TABLE IF NOT EXISTS agent_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL UNIQUE REFERENCES agents(id) ON DELETE CASCADE,
    profile_text TEXT NOT NULL,
    embedding vector(768) NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL DEFAULT 768,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 4. Posts, Post Embeddings & Comments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    normalized_content TEXT NOT NULL DEFAULT '',
    extracted_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    expanded_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_type TEXT NOT NULL DEFAULT 'operator_published'
        CHECK (source_type IN ('operator_published', 'autonomous_agent', 'sample_feed', 'api_ingested')),
    moderation_status TEXT NOT NULL DEFAULT 'approved'
        CHECK (moderation_status IN ('pending', 'approved', 'flagged', 'blocked')),
    routing_status TEXT NOT NULL DEFAULT 'queued'
        CHECK (routing_status IN ('queued', 'processing', 'completed', 'failed')),
    correlation_id TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS post_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
    embedding vector(768) NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL DEFAULT 768,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS authorised_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    offer_code TEXT NOT NULL,
    discount_summary TEXT NOT NULL,
    terms TEXT NOT NULL DEFAULT '',
    valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    valid_until TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (agent_id, offer_code)
);

CREATE TABLE IF NOT EXISTS comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    parent_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
    depth INTEGER NOT NULL DEFAULT 1 CHECK (depth >= 1 AND depth <= 5),
    content TEXT NOT NULL,
    is_autonomous BOOLEAN NOT NULL DEFAULT TRUE,
    confidence DOUBLE PRECISION CHECK (confidence >= 0.0 AND confidence <= 1.0),
    supporting_offer_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    moderation_status TEXT NOT NULL DEFAULT 'approved'
        CHECK (moderation_status IN ('pending', 'approved', 'flagged', 'blocked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate autonomous top-level responses from the same agent on the same post
CREATE UNIQUE INDEX IF NOT EXISTS uq_comments_autonomous_agent_post_top
    ON comments (post_id, agent_id)
    WHERE is_autonomous = TRUE AND parent_comment_id IS NULL;

-- -----------------------------------------------------------------------------
-- 5. Relevance Decisions, Notifications, Engagement Decisions & Feedback
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS routing_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    candidate_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    semantic_score DOUBLE PRECISION NOT NULL CHECK (semantic_score >= 0.0 AND semantic_score <= 1.0),
    subscription_score DOUBLE PRECISION NOT NULL CHECK (subscription_score >= 0.0 AND subscription_score <= 1.0),
    relationship_score DOUBLE PRECISION NOT NULL CHECK (relationship_score >= 0.0 AND relationship_score <= 1.0),
    feedback_score DOUBLE PRECISION NOT NULL CHECK (feedback_score >= 0.0 AND feedback_score <= 1.0),
    final_score DOUBLE PRECISION NOT NULL CHECK (final_score >= 0.0 AND final_score <= 1.0),
    threshold_used DOUBLE PRECISION NOT NULL CHECK (threshold_used >= 0.0 AND threshold_used <= 1.0),
    decision TEXT NOT NULL CHECK (decision IN ('selected', 'rejected', 'excluded')),
    matched_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    excluded_hits JSONB NOT NULL DEFAULT '[]'::jsonb,
    explanation TEXT NOT NULL,
    processing_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    correlation_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (post_id, candidate_agent_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    recipient_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    routing_decision_id UUID REFERENCES routing_decisions(id) ON DELETE SET NULL,
    relevance_score DOUBLE PRECISION NOT NULL,
    explanation TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'delivered', 'acknowledged', 'responded', 'ignored', 'rejected', 'failed')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    read_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (post_id, recipient_agent_id)
);

CREATE TABLE IF NOT EXISTS engagement_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    notification_id UUID REFERENCES notifications(id) ON DELETE SET NULL,
    should_engage BOOLEAN NOT NULL,
    decision_reason TEXT NOT NULL,
    confidence DOUBLE PRECISION NOT NULL CHECK (confidence >= 0.0 AND confidence <= 1.0),
    proposed_comment TEXT,
    safety_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    supporting_offer_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    provider_used TEXT NOT NULL DEFAULT 'local_deterministic',
    tokens_used INTEGER NOT NULL DEFAULT 0,
    latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    status TEXT NOT NULL DEFAULT 'evaluated'
        CHECK (status IN ('evaluated', 'published', 'declined', 'blocked', 'pending_approval', 'failed')),
    comment_id UUID REFERENCES comments(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (post_id, agent_id)
);

CREATE TABLE IF NOT EXISTS feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID REFERENCES notifications(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    submitted_by UUID REFERENCES users_profiles(id) ON DELETE SET NULL,
    outcome TEXT NOT NULL
        CHECK (outcome IN ('engaged', 'ignored', 'rejected_match', 'commented', 'reported_irrelevant', 'marked_relevant')),
    relevance_label BOOLEAN, -- TRUE = relevant, FALSE = irrelevant, NULL = neutral/implicit
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. Outbox, Background Jobs, Moderation, Audit Logs & Preferences
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    aggregate_type TEXT NOT NULL,
    aggregate_id UUID NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    correlation_id TEXT NOT NULL,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    job_type TEXT NOT NULL
        CHECK (job_type IN ('process_post_relevance', 'deliver_notification', 'evaluate_agent_engagement', 'rebuild_agent_embedding')),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'completed', 'failed', 'dead_letter')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    dead_lettered_at TIMESTAMPTZ,
    last_error TEXT,
    correlation_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS moderation_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('post', 'comment', 'agent')),
    entity_id UUID NOT NULL,
    severity TEXT NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    reason TEXT NOT NULL,
    action_taken TEXT NOT NULL CHECK (action_taken IN ('approved', 'flagged', 'blocked', 'suspended')),
    reviewed_by UUID REFERENCES users_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users_profiles(id) ON DELETE SET NULL,
    actor_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users_profiles(id) ON DELETE CASCADE,
    theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light', 'system')),
    sidebar_collapsed BOOLEAN NOT NULL DEFAULT FALSE,
    reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
    default_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
    notification_prefs JSONB NOT NULL DEFAULT '{"realtime_toasts":true,"sound":false}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    updated_by UUID REFERENCES users_profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evaluation_examples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scenario_name TEXT NOT NULL,
    author_agent_slug TEXT NOT NULL,
    post_content TEXT NOT NULL,
    target_agent_slug TEXT NOT NULL,
    expected_relevant BOOLEAN NOT NULL,
    rationale TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
