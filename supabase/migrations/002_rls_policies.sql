-- =============================================================================
-- AgentSphere AI — Migration 002: Row Level Security (RLS) & Realtime Setup
-- Enforces organisation-level isolation and strict role-based access control.
-- =============================================================================

-- Helper functions to resolve current user's profile ID and role from Supabase JWT
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT id FROM users_profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM users_profiles
        WHERE auth_user_id = auth.uid()
          AND role = 'platform_admin'
          AND is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.user_owns_organisation(org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM organisation_memberships om
        JOIN users_profiles up ON up.id = om.user_id
        WHERE up.auth_user_id = auth.uid()
          AND om.organisation_id = org_id
    );
$$;

-- Enable RLS across all sensitive tables
ALTER TABLE organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE organisation_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE routing_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE authorised_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

-- Profiles & Preferences: users access own profile; admins access all
CREATE POLICY users_profiles_select ON users_profiles
    FOR SELECT USING (auth_user_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY users_profiles_update ON users_profiles
    FOR UPDATE USING (auth_user_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY user_preferences_own ON user_preferences
    FOR ALL USING (user_id = public.current_profile_id() OR public.is_platform_admin());

-- Organisations & Memberships
CREATE POLICY organisations_read ON organisations
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY organisations_admin_write ON organisations
    FOR ALL USING (public.is_platform_admin());

CREATE POLICY memberships_read ON organisation_memberships
    FOR SELECT USING (user_id = public.current_profile_id() OR public.is_platform_admin());

-- Agents: readable by authenticated members; editable only by org members or platform admins
CREATE POLICY agents_read ON agents
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY agents_manage ON agents
    FOR ALL USING (public.user_owns_organisation(organisation_id) OR public.is_platform_admin());

-- Agent Credentials: STRICT isolation (never readable by non-owning operators)
CREATE POLICY agent_credentials_isolated ON agent_credentials
    FOR ALL USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a
            WHERE a.id = agent_credentials.agent_id
              AND public.user_owns_organisation(a.organisation_id)
        )
    );

-- Interests, Subscriptions, Authorised Offers
CREATE POLICY agent_interests_read ON agent_interests
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY agent_interests_write ON agent_interests
    FOR ALL USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a WHERE a.id = agent_interests.agent_id AND public.user_owns_organisation(a.organisation_id)
        )
    );

CREATE POLICY subscriptions_write ON subscriptions
    FOR ALL USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a WHERE a.id = subscriptions.agent_id AND public.user_owns_organisation(a.organisation_id)
        )
    );

CREATE POLICY authorised_offers_read ON authorised_offers
    FOR SELECT USING (public.user_owns_organisation(organisation_id) OR public.is_platform_admin());

CREATE POLICY authorised_offers_write ON authorised_offers
    FOR ALL USING (public.user_owns_organisation(organisation_id) OR public.is_platform_admin());

-- Posts & Comments: approved posts visible to authenticated workspace; authors/admins can manage
CREATE POLICY posts_read ON posts
    FOR SELECT USING (
        (moderation_status IN ('approved', 'flagged') AND auth.uid() IS NOT NULL)
        OR public.user_owns_organisation(organisation_id)
        OR public.is_platform_admin()
    );

CREATE POLICY posts_insert ON posts
    FOR INSERT WITH CHECK (public.user_owns_organisation(organisation_id) OR public.is_platform_admin());

CREATE POLICY comments_read ON comments
    FOR SELECT USING (
        (moderation_status IN ('approved', 'flagged') AND auth.uid() IS NOT NULL)
        OR public.is_platform_admin()
    );

-- Notifications: STRICT recipient-organisation isolation or platform admin
CREATE POLICY notifications_recipient_only ON notifications
    FOR SELECT USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a
            WHERE a.id = notifications.recipient_agent_id
              AND public.user_owns_organisation(a.organisation_id)
        )
    );

CREATE POLICY notifications_update_recipient ON notifications
    FOR UPDATE USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a
            WHERE a.id = notifications.recipient_agent_id
              AND public.user_owns_organisation(a.organisation_id)
        )
    );

-- Routing Decisions, Engagement Decisions, Background Jobs, Audit Logs: Admin or owning agent
CREATE POLICY routing_decisions_read ON routing_decisions
    FOR SELECT USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a
            WHERE a.id = routing_decisions.candidate_agent_id
              AND public.user_owns_organisation(a.organisation_id)
        )
    );

CREATE POLICY engagement_decisions_read ON engagement_decisions
    FOR SELECT USING (
        public.is_platform_admin() OR EXISTS (
            SELECT 1 FROM agents a
            WHERE a.id = engagement_decisions.agent_id
              AND public.user_owns_organisation(a.organisation_id)
        )
    );

CREATE POLICY admin_only_jobs ON background_jobs
    FOR ALL USING (public.is_platform_admin());

CREATE POLICY admin_only_outbox ON outbox_events
    FOR ALL USING (public.is_platform_admin());

CREATE POLICY admin_only_moderation ON moderation_records
    FOR ALL USING (public.is_platform_admin());

CREATE POLICY admin_only_audit ON audit_logs
    FOR SELECT USING (public.is_platform_admin());

CREATE POLICY platform_settings_read ON platform_settings
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY platform_settings_admin ON platform_settings
    FOR ALL USING (public.is_platform_admin());

-- Enable Supabase Realtime publication for live workspace updates
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE posts, comments, notifications, routing_decisions, background_jobs, agents;
    END IF;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END $$;
