"""Provider registry - the single place that knows local from Azure.

Business logic calls get_ai()/get_store()/get_notifier(). It never imports an
Azure SDK, so cutover is a .env change rather than a refactor.
"""

from __future__ import annotations

from functools import lru_cache

from src.config import ROOT, Settings, get_settings

from .ai.foundry import FoundryClient
from .index import build_index
from .notify.acs_email import AcsEmailNotifier
from .notify.mailpit import MailpitNotifier
from .state import FileEventLog, build_event_log
from .storage.azure_blob import AzureBlobStore
from .storage.local_fs import LocalDocumentStore


@lru_cache(maxsize=1)
def get_ai(s: Settings | None = None) -> FoundryClient:
    return FoundryClient(s or get_settings())


@lru_cache(maxsize=1)
def get_store(s: Settings | None = None):
    s = s or get_settings()
    return AzureBlobStore(s) if s.storage == "azure" else LocalDocumentStore(s)


@lru_cache(maxsize=1)
def get_notifier(s: Settings | None = None):
    s = s or get_settings()
    return AcsEmailNotifier(s) if s.notify == "acs" else MailpitNotifier(s)


@lru_cache(maxsize=1)
def get_event_log(s: Settings | None = None):
    return build_event_log(s or get_settings(), ROOT)


@lru_cache(maxsize=1)
def get_index(s: Settings | None = None):
    return build_index(s or get_settings(), ROOT)


@lru_cache(maxsize=1)
def get_secrets(s: Settings | None = None):
    s = s or get_settings()
    if s.secrets_provider == "keyvault":
        from .secrets.keyvault import KeyVaultSecrets

        return KeyVaultSecrets(s)
    from .secrets.dotenv_provider import DotenvSecrets

    return DotenvSecrets(s)
