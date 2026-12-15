"""Key Vault secrets. Enabled by SECRETS=keyvault at cutover.

Uses managed identity, so no credential ever reaches the config file.
Needs Key Vault Secrets Officer (write) or Secrets User (read).
"""

from __future__ import annotations

import os

from src.config import Settings


class KeyVaultSecrets:
    def __init__(self, settings: Settings):
        from azure.identity import DefaultAzureCredential
        from azure.keyvault.secrets import SecretClient

        vault = os.getenv("KEYVAULT_URI") or os.getenv("KEY_VAULT_URI")
        if not vault:
            raise RuntimeError("KEYVAULT_URI is not set")
        self._client = SecretClient(vault_url=vault, credential=DefaultAzureCredential())

    def get(self, name: str, default: str | None = None) -> str | None:
        try:
            return self._client.get_secret(name).value
        except Exception:
            return default
