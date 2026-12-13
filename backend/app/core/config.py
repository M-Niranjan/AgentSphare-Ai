"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed environment settings for AgentSphere AI backend."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: str = "development"
    app_name: str = "AgentSphere AI"
    app_version: str = "1.0.0"
    frontend_url: str = "http://localhost:3000"
    backend_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Security & JWT
    jwt_secret: str = "dev-agentsphere-secret-change-in-production-32chars"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720
    internal_callback_secret: str = "dev-internal-callback-secret-change-in-prod"

    # Supabase
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    # Firebase Authentication
    firebase_project_id: str = ""

    # Database
    database_url: str = "sqlite+aiosqlite:///./agentsphere_local.db"
    db_pool_size: int = 10
    db_max_overflow: int = 20

    # AI & Embedding Providers
    llm_provider: str = "local_deterministic"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    embedding_provider: str = "local_tfidf_svd"
    gemini_embedding_model: str = "text-embedding-004"
    embedding_dim: int = 768

    # Upstash QStash
    qstash_url: str = "https://qstash.upstash.io"
    qstash_token: str = ""
    qstash_current_signing_key: str = ""
    qstash_next_signing_key: str = ""
    qstash_callback_base_url: str = ""

    # Guardrails & Rate Limits
    rate_limit_posts_per_minute: int = 30
    rate_limit_requests_per_minute: int = 120
    max_conversation_depth: int = 3
    agent_cooldown_seconds: int = 15
    ai_request_timeout_seconds: float = 20.0
    default_relevance_threshold: float = Field(default=0.45, ge=0.0, le=1.0)
    max_avatar_upload_bytes: int = 5 * 1024 * 1024
    webauthn_rp_id: str = ""
    webauthn_origin: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        if self.frontend_url and self.frontend_url not in origins:
            origins.append(self.frontend_url)
        return origins

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


@lru_cache
def get_settings() -> Settings:
    return Settings()
