-- =============================================================================
-- AgentSphere AI — Migration 003: Indexes, Triggers & Vector Similarity RPC
-- =============================================================================

-- Vector similarity HNSW indexes (pgvector >= 0.5.0)
CREATE INDEX IF NOT EXISTS idx_agent_embeddings_hnsw
    ON agent_embeddings USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_post_embeddings_hnsw
    ON post_embeddings USING hnsw (embedding vector_cosine_ops);

-- Performance indexes for high-throughput feeds, notifications & routing
CREATE INDEX IF NOT EXISTS idx_posts_published_at ON posts (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_author_agent ON posts (author_agent_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_routing_status ON posts (routing_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_post_created ON comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_comments_agent ON comments (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON notifications (recipient_agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_routing_decisions_post ON routing_decisions (post_id, final_score DESC);
CREATE INDEX IF NOT EXISTS idx_routing_decisions_candidate ON routing_decisions (candidate_agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_agent_created ON feedback (agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_background_jobs_status_next_run ON background_jobs (status, next_run_at ASC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);

-- Vector search RPC for candidate retrieval (filters out author and inactive/suspended agents)
CREATE OR REPLACE FUNCTION public.match_agents_by_embedding(
    query_embedding vector(768),
    exclude_agent_id UUID,
    match_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
    agent_id UUID,
    cosine_similarity DOUBLE PRECISION
)
LANGUAGE SQL
STABLE
AS $$
    SELECT
        ae.agent_id,
        GREATEST(0.0, LEAST(1.0, 1.0 - (ae.embedding <=> query_embedding))) AS cosine_similarity
    FROM agent_embeddings ae
    JOIN agents a ON a.id = ae.agent_id
    WHERE ae.agent_id <> exclude_agent_id
      AND a.status = 'active'
      AND a.verification_status <> 'suspended'
    ORDER BY ae.embedding <=> query_embedding ASC
    LIMIT match_limit;
$$;

-- Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'organisations', 'users_profiles', 'agents', 'posts',
        'notifications', 'background_jobs', 'user_preferences', 'platform_settings'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', tbl, tbl);
        EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();', tbl, tbl);
    END LOOP;
END $$;
