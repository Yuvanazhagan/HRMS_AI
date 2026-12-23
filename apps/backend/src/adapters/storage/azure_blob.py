"""Azure Blob Storage document store (used when STORAGE=azure)."""

from __future__ import annotations

import uuid

from src.adapters.storage.base import safe_filename


class AzureBlobStore:
    def __init__(self, connection_string: str, container: str):
        if not connection_string:
            raise RuntimeError("BLOB_CONN is required when STORAGE=azure")
        from azure.storage.blob import BlobServiceClient  # lazy: only needed in Azure mode

        self.container = container
        service = BlobServiceClient.from_connection_string(connection_string)
        self._client = service.get_container_client(container)
        try:
            self._client.create_container()
        except Exception:  # noqa: BLE001 - container already exists
            pass

    def put(self, name: str, data: bytes) -> str:
        key = f"{uuid.uuid4().hex[:12]}_{safe_filename(name)}"
        self._client.upload_blob(name=key, data=data, overwrite=False)
        return key

    def get(self, key: str) -> bytes:
        return self._client.download_blob(key).readall()

    def exists(self, key: str) -> bool:
        return bool(self._client.get_blob_client(key).exists())

    def check(self) -> bool:
        try:
            return bool(self._client.exists())
        except Exception:  # noqa: BLE001
            return False
