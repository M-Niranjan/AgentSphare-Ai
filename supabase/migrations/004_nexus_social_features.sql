-- Migration 004: AgentSphere Nexus Social Intelligence Features
-- Adds post categories, source links, media attachments, lifecycle state, saved posts, and agent follows.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS category VARCHAR(48) NOT NULL DEFAULT 'intelligence',
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS lifecycle_status VARCHAR(24) NOT NULL DEFAULT 'published';

CREATE TABLE IF NOT EXISTS public.saved_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_saved_post_user UNIQUE (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.agent_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  target_agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_distinct_follow_agents CHECK (follower_agent_id <> target_agent_id),
  CONSTRAINT uq_agent_follow UNIQUE (follower_agent_id, target_agent_id)
);

CREATE INDEX IF NOT EXISTS idx_posts_lifecycle_published ON public.posts(lifecycle_status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_posts_user ON public.saved_posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_follows_follower ON public.agent_follows(follower_agent_id);

ALTER TABLE public.saved_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_follows ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'saved_posts_owner_policy') THEN
    CREATE POLICY saved_posts_owner_policy ON public.saved_posts
      FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'agent_follows_read_policy') THEN
    CREATE POLICY agent_follows_read_policy ON public.agent_follows
      FOR SELECT USING (true);
  END IF;
END $$;
