"""Configuration. Everything that differs between local and Azure lives here.

Values come from environment variables, optionally loaded from apps/backend/.env.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent  # apps/backend/
load_dotenv(ROOT / ".env")


def _s(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _b(name: str, default: bool = False) -> bool:
    return _s(name, "true" if default else "false").lower() in ("1", "true", "yes", "on")


def _i(name: str, default: int) -> int:
    try:
        return int(_s(name, str(default)) or str(default))
    except ValueError:
        return default


def _path(name: str, default: str) -> Path:
    raw = Path(_s(name, default))
    return raw if raw.is_absolute() else (ROOT / raw).resolve()


@dataclass(frozen=True)
class Settings:
    app_name: str = "hrms-preboarding-backend"
    version: str = "0.1.0"

    # PostgreSQL
    pg_dsn: str = field(default_factory=lambda: _s("PG_DSN"))

    # Document storage: local | azure
    storage: str = field(default_factory=lambda: _s("STORAGE", "local").lower())
    local_store: Path = field(default_factory=lambda: _path("LOCAL_STORE", "data/store"))
    blob_conn: str = field(default_factory=lambda: _s("BLOB_CONN"))
    blob_container: str = field(default_factory=lambda: _s("BLOB_CONTAINER", "preboarding"))

    portal_url: str = field(default_factory=lambda: _s("PORTAL_URL", "http://localhost:3000"))

    # Email (SMTP). Defaults target local Mailpit; point to a real SMTP relay for real delivery.
    smtp_host: str = field(default_factory=lambda: _s("SMTP_HOST", "localhost"))
    smtp_port: int = field(default_factory=lambda: int(_s("SMTP_PORT", "1025") or "1025"))
    smtp_user: str = field(default_factory=lambda: _s("SMTP_USER"))
    smtp_password: str = field(default_factory=lambda: _s("SMTP_PASSWORD"))
    smtp_from: str = field(default_factory=lambda: _s("SMTP_FROM", "preboarding@local.test"))
    smtp_tls: bool = field(default_factory=lambda: _b("SMTP_TLS", False))   # STARTTLS (e.g. port 587)
    smtp_ssl: bool = field(default_factory=lambda: _b("SMTP_SSL", False))   # implicit TLS (e.g. port 465)

    # AI document validation via OpenCode API: local (rules only) | hybrid
    # hybrid = Mistral Large 4 reads images -> DeepSeek V4.1 Flash validates the text.
    validation_mode: str = field(default_factory=lambda: _s("VALIDATION_MODE", "local").lower())
    opencode_api_key: str = field(default_factory=lambda: _s("OPENCODE_API_KEY"))
    opencode_base_url: str = field(
        default_factory=lambda: _s(
            "OPENCODE_BASE_URL", "https://opencode.ai/inference/openai/v1"
        ).rstrip("/")
    )
    opencode_vision_model: str = field(
        default_factory=lambda: _s("OPENCODE_VISION_MODEL", "mistral-large-4")
    )
    opencode_validation_model: str = field(
        default_factory=lambda: _s("OPENCODE_VALIDATION_MODEL", "deepseek-v4.1-flash")
    )
    opencode_timeout: int = field(default_factory=lambda: _i("OPENCODE_TIMEOUT_SECONDS", 90))

    @property
    def hybrid_validation_enabled(self) -> bool:
        """Hybrid AI runs only when explicitly enabled and an API key is present."""
        return self.validation_mode == "hybrid" and bool(self.opencode_api_key)

    def require_db(self) -> None:
        if not self.pg_dsn:
            raise RuntimeError("PG_DSN is not set - copy .env.example to .env")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
