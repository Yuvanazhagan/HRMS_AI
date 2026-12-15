"""Configuration. Everything that differs between local and Azure lives here.

Switch a whole layer by changing one env var:
    STORAGE=local|azure   NOTIFY=mailpit|acs   SECRETS=dotenv|keyvault
    EVENTLOG=file|postgres   AI_AUTH=key|entra
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


def _s(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _i(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    # AI
    ai_auth: str = field(default_factory=lambda: _s("AI_AUTH", "key"))
    ai_endpoint: str = field(default_factory=lambda: _s("AI_ENDPOINT").rstrip("/"))
    ai_key: str = field(default_factory=lambda: _s("AI_KEY"))
    project_endpoint: str = field(default_factory=lambda: _s("PROJECT_ENDPOINT").rstrip("/"))
    model_main: str = field(default_factory=lambda: _s("MODEL_MAIN", "gpt-6-luna"))
    model_fast: str = field(default_factory=lambda: _s("MODEL_FAST", "gpt-5.4-nano"))
    model_ocr: str = field(default_factory=lambda: _s("MODEL_OCR", "mistral-ocr-4-0"))
    model_embed: str = field(default_factory=lambda: _s("MODEL_EMBED", "text-embedding-3-small"))

    # providers
    storage: str = field(default_factory=lambda: _s("STORAGE", "local"))
    notify: str = field(default_factory=lambda: _s("NOTIFY", "mailpit"))
    secrets_provider: str = field(default_factory=lambda: _s("SECRETS", "dotenv"))
    eventlog: str = field(default_factory=lambda: _s("EVENTLOG", "file"))
    index_provider: str = field(default_factory=lambda: _s("INDEX", "file"))

    # local storage
    local_store: Path = field(default_factory=lambda: Path(_s("LOCAL_STORE", "./data/store")))

    # azure storage
    blob_conn: str = field(default_factory=lambda: _s("BLOB_CONN"))
    blob_container: str = field(default_factory=lambda: _s("BLOB_CONTAINER", "preboarding"))

    # notification
    smtp_host: str = field(default_factory=lambda: _s("SMTP_HOST", "localhost"))
    smtp_port: int = field(default_factory=lambda: _i("SMTP_PORT", 1025))
    mail_from: str = field(default_factory=lambda: _s("MAIL_FROM", "preboarding@local.test"))
    acs_endpoint: str = field(default_factory=lambda: _s("ACS_ENDPOINT"))
    acs_sender: str = field(default_factory=lambda: _s("ACS_SENDER"))

    # state
    pg_dsn: str = field(default_factory=lambda: _s("PG_DSN", ""))

    def require_ai(self) -> None:
        if not self.ai_endpoint:
            raise RuntimeError("AI_ENDPOINT is not set - copy .env.example to .env")
        if self.ai_auth == "key" and not self.ai_key:
            raise RuntimeError("AI_AUTH=key but AI_KEY is empty")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
