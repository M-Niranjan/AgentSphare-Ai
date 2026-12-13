-- =============================================================================
-- AgentSphere AI — Migration 005: Enterprise Settings & Personalisation Centre
-- Adds profile details, rich preferences, persistent avatar media storage,
-- active session tracking, login history, TOTP MFA metadata & WebAuthn passkeys.
-- =============================================================================

ALTER TABLE public.users_profiles
  ADD COLUMN IF NOT EXISTS display_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS phone VARCHAR(32),
  ADD COLUMN IF NOT EXISTS organisation_name VARCHAR(200),
  ADD COLUMN IF NOT EXISTS professional_role VARCHAR(160),
  ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS city VARCHAR(120),
  ADD COLUMN IF NOT EXISTS country VARCHAR(120),
  ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(32) NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS totp_secret TEXT,
  ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS recovery_email VARCHAR(255),
  ADD COLUMN IF NOT EXISTS recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS recovery_codes_hashes JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS appearance_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS accessibility_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS privacy_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.user_avatars (
  user_id UUID PRIMARY KEY REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  mime_type VARCHAR(64) NOT NULL,
  image_bytes BYTEA NOT NULL,
  etag VARCHAR(64) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  jti VARCHAR(96) NOT NULL UNIQUE,
  device_type VARCHAR(32) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(64) NOT NULL DEFAULT 'Unknown Browser',
  os VARCHAR(64) NOT NULL DEFAULT 'Unknown OS',
  ip_prefix VARCHAR(64),
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  public_key_pem TEXT NOT NULL,
  alg INTEGER NOT NULL DEFAULT -7,
  sign_count INTEGER NOT NULL DEFAULT 0,
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.user_login_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  method VARCHAR(32) NOT NULL DEFAULT 'password',
  status VARCHAR(32) NOT NULL DEFAULT 'success',
  device_type VARCHAR(32) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(64) NOT NULL DEFAULT 'Unknown Browser',
  os VARCHAR(64) NOT NULL DEFAULT 'Unknown OS',
  location_hint VARCHAR(160),
  ip_prefix VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON public.user_sessions(user_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_passkeys_user ON public.user_passkeys(user_id);
CREATE INDEX IF NOT EXISTS idx_user_login_events_user ON public.user_login_events(user_id, created_at DESC);

ALTER TABLE public.user_avatars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_login_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'user_avatars_own_policy') THEN
    CREATE POLICY user_avatars_own_policy ON public.user_avatars FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'user_sessions_own_policy') THEN
    CREATE POLICY user_sessions_own_policy ON public.user_sessions FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'user_passkeys_own_policy') THEN
    CREATE POLICY user_passkeys_own_policy ON public.user_passkeys FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'user_login_events_own_policy') THEN
    CREATE POLICY user_login_events_own_policy ON public.user_login_events FOR SELECT USING (auth.uid() = user_id);
  END IF;
END $$;
