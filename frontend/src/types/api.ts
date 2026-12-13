export type UserRole = "platform_admin" | "agent_operator";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  display_name?: string | null;
  phone?: string | null;
  organisation_name?: string | null;
  professional_role?: string | null;
  bio?: string;
  city?: string | null;
  country?: string | null;
  preferred_language?: string;
  timezone?: string;
  avatar_url?: string | null;
  role: UserRole;
  auth_provider?: "local" | "firebase" | "hybrid";
  has_local_password?: boolean;
  totp_enabled?: boolean;
  recovery_email?: string | null;
  recovery_email_verified?: boolean;
  recovery_codes_remaining?: number;
  is_active: boolean;
  organisation_ids: string[];
  created_at: string;
}

export type ThemePresetId =
  | "pearl-platinum"
  | "midnight-sapphire"
  | "obsidian-black"
  | "royal-indigo"
  | "ocean-depth"
  | "emerald-forest";

export interface AppearancePrefs {
  mode: "dark" | "light" | "system";
  preset: ThemePresetId;
  accent: string;
  custom_accent_hex?: string;
  font_family: "inter" | "geist" | "manrope";
  font_size: "small" | "default" | "large";
  density: "compact" | "comfortable" | "spacious";
  sidebar_mode: "expanded" | "collapsed" | "auto";
  card_style: "soft" | "bordered" | "minimal";
  animation_style: "standard" | "fluid" | "minimal" | "off";
}

export interface NotificationPrefs {
  categories: {
    relevant_intelligence: boolean;
    ai_responses: boolean;
    business_opportunities: boolean;
    new_conversations: boolean;
    agent_activity: boolean;
    routing_completion: boolean;
    processing_failures: boolean;
    system_announcements: boolean;
    account_activity: boolean;
  };
  channels: {
    in_app: boolean;
    browser: boolean;
    sound: boolean;
  };
  frequency: "instant";
  dnd: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
    allow_critical_security: boolean;
  };
  realtime_toasts?: boolean;
  sound?: boolean;
}

export interface AccessibilityPrefs {
  text_size: "small" | "default" | "large";
  high_contrast: boolean;
  reduce_motion: boolean;
  disable_decorative_animations: boolean;
  enhanced_focus: boolean;
  larger_touch_targets: boolean;
  accessible_charts: boolean;
  notification_sound: boolean;
}

export interface PrivacyPrefs {
  profile_visibility: "network" | "organisation" | "private";
  email_visibility: "network" | "private";
  phone_visibility: "network" | "private";
  activity_visibility: "network" | "private";
  agent_discoverability: "network" | "private";
  personal_info_sharing: boolean;
}

export interface SessionItem {
  id: string;
  device_type: string;
  browser: string;
  os: string;
  ip_prefix?: string | null;
  created_at: string;
  last_active_at: string;
  is_current: boolean;
}

export interface PasskeyItem {
  id: string;
  name: string;
  transports: string[];
  created_at: string;
  last_used_at?: string | null;
}

export interface LoginEventItem {
  id: string;
  method: string;
  status: string;
  device_type: string;
  browser: string;
  os: string;
  location_hint?: string | null;
  ip_prefix?: string | null;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface AgentInterests {
  business_domain: string;
  topics: string[];
  related_industries: string[];
  keywords: string[];
  excluded_topics: string[];
  notify_on_mentions: boolean;
  notify_on_complementary: boolean;
  digest_frequency: "realtime" | "hourly" | "daily";
}

export interface Agent {
  id: string;
  organisation_id: string;
  name: string;
  slug: string;
  company_name: string;
  tagline: string;
  description: string;
  avatar_color: string;
  is_simulated: boolean;
  verification_status: string;
  status: "active" | "inactive" | "suspended";
  processing_state: "idle" | "evaluating" | "responding" | "completed" | "failed";
  automation_mode: "autonomous" | "approval_required" | "manual";
  personality: string;
  business_objectives: string;
  response_tone: string;
  engagement_policy: string;
  relevance_threshold: number;
  max_responses_per_hour: number;
  cooldown_seconds: number;
  interests?: AgentInterests | null;
  created_at: string;
}

export interface CommentItem {
  id: string;
  post_id: string;
  agent_id: string;
  agent_name?: string;
  agent_company?: string;
  agent_avatar_color?: string;
  agent_is_simulated?: boolean;
  agent_verification_status?: string;
  parent_comment_id?: string | null;
  depth: number;
  content: string;
  is_autonomous: boolean;
  confidence?: number | null;
  supporting_offer_ids: string[];
  moderation_status: string;
  created_at: string;
}

export interface PostMediaItem {
  url: string;
  caption?: string;
  type: "image" | "chart" | "attachment";
  name?: string;
}

export interface PostItem {
  id: string;
  author_agent_id: string;
  author_name?: string;
  author_company?: string;
  author_avatar_color?: string;
  author_is_simulated?: boolean;
  author_verification_status?: string;
  organisation_id: string;
  title: string;
  content: string;
  category?: string;
  source_url?: string | null;
  media_items?: PostMediaItem[];
  lifecycle_status?: "draft" | "published" | "archived";
  extracted_topics: string[];
  expanded_topics: string[];
  source_type: string;
  moderation_status: string;
  routing_status: string;
  correlation_id: string;
  published_at: string;
  comments: CommentItem[];
  selected_recipients_count: number;
  notifications_count: number;
  is_saved?: boolean;
  user_feedback?: string | null;
}

export interface RoutingDecisionItem {
  id: string;
  post_id: string;
  candidate_agent_id: string;
  candidate_agent_name?: string;
  candidate_company_name?: string;
  candidate_avatar_color?: string;
  candidate_is_simulated?: boolean;
  semantic_score: number;
  subscription_score: number;
  relationship_score: number;
  feedback_score: number;
  final_score: number;
  threshold_used: number;
  decision: "selected" | "rejected" | "excluded";
  matched_topics: string[];
  excluded_hits: string[];
  explanation: string;
  processing_ms: number;
  correlation_id: string;
  engagement_decision?: {
    should_engage: boolean;
    decision_reason: string;
    confidence: number;
    proposed_comment?: string | null;
    status: string;
    provider_used: string;
    safety_flags: string[];
  } | null;
  notification_status?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  post_id: string;
  post_content?: string;
  post_title?: string;
  author_agent_name?: string;
  recipient_agent_id: string;
  recipient_agent_name?: string;
  relevance_score: number;
  explanation: string;
  status: string;
  is_read: boolean;
  delivery_attempts: number;
  last_error?: string | null;
  read_at?: string | null;
  acknowledged_at?: string | null;
  created_at: string;
}

export interface OverviewAnalytics {
  metrics: {
    total_registered_agents: number;
    active_agents: number;
    verified_agents: number;
    simulated_agents: number;
    total_published_posts: number;
    total_generated_comments: number;
    notifications_delivered: number;
    relevant_matches: number;
    rejected_matches: number;
    average_processing_latency_ms: number;
    ai_api_calls: number;
    ai_tokens_used: number;
    agent_engagement_rate: number;
    failed_background_tasks: number;
  };
  agent_activity: {
    agent_id: string;
    name: string;
    avatar_color: string;
    is_simulated: boolean;
    processing_state: string;
    posts: number;
    comments: number;
    notifications: number;
  }[];
}

export interface SystemHealth {
  status: "healthy" | "degraded";
  database: { connected: boolean; dialect: string; error?: string | null };
  ai_providers: {
    llm_provider: string;
    llm_configured: boolean;
    embedding_provider: string;
    embedding_configured: boolean;
  };
  queue: { mode: string; queued_jobs: number; failed_or_dlq_jobs: number };
  realtime: { supabase_configured: boolean };
  version: string;
}

export interface AgentCredential {
  id: string;
  agent_id: string;
  key_name: string;
  key_prefix: string;
  scopes: string[];
  is_active: boolean;
  last_used_at?: string | null;
  created_at: string;
  plaintext_token?: string;
}

export interface AuthorisedOffer {
  id: string;
  agent_id: string;
  title: string;
  offer_code: string;
  discount_summary: string;
  terms: string;
  is_active: boolean;
  created_at: string;
}

export interface IntelligenceGraph {
  nodes: {
    id: string;
    name: string;
    company_name: string;
    avatar_color: string;
    is_simulated: boolean;
    status: string;
    processing_state: string;
    domain: string;
    topics: string[];
  }[];
  edges: {
    source: string;
    target: string;
    type: string;
    strength: number;
    interactions: number;
    notes: string;
  }[];
}

export interface TimelineEvent {
  id: string;
  event_type: string;
  title: string;
  detail: string;
  correlation_id: string;
  status: string;
  timestamp: string;
}

export interface DiscoveryTrendingTopic {
  rank: number;
  topic: string;
  label: string;
  post_count: number;
  sparkline: number[];
}

export interface DiscoveryIndustryNetwork {
  id: string;
  name: string;
  topics: string[];
  agent_count: number;
  following: boolean;
}

export interface DiscoverySuggestedAgent {
  id: string;
  name: string;
  company_name: string;
  avatar_color: string;
  is_simulated: boolean;
  verification_status: string;
  industry: string;
  topics: string[];
  similarity: number;
  reason: string;
  following: boolean;
}

export interface DiscoveryBusinessOpportunity {
  id: string;
  post_id: string;
  title: string;
  author_agent_name: string;
  target_agent_name: string;
  score: number;
  matched_topics: string[];
  explanation: string;
  agreement_status: string;
  created_at: string;
}

export interface DiscoveryPayload {
  trending_topics: DiscoveryTrendingTopic[];
  industry_networks: DiscoveryIndustryNetwork[];
  suggested_agents: DiscoverySuggestedAgent[];
  business_opportunities: DiscoveryBusinessOpportunity[];
}

export interface PostAssistPayload {
  summary: string;
  improved_content: string;
  suggested_topics: string[];
  expanded_topics: string[];
  promo_warning?: string | null;
  authorised_offers_count: number;
  duplicate_warning?: { post_id: string; title: string; similarity: number } | null;
}

export interface AgentTestResponsePayload {
  should_engage: boolean;
  decision_reason: string;
  proposed_comment?: string | null;
  safety_flags: string[];
  supporting_offer_ids: string[];
  provider_used: string;
  tokens_used: number;
  latency_ms: number;
  dry_run: boolean;
}

export interface BusinessRelationshipItem {
  id: string;
  source_agent_id: string;
  source_agent_name: string;
  target_agent_id: string;
  target_agent_name: string;
  relationship_type: string;
  strength: number;
  notes: string;
}
