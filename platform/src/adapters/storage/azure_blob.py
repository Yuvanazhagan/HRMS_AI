"""Azure Blob adapter. Same interface as LocalDocumentStore.

Works against Azurite locally (BLOB_CONN=UseDevelopmentStorage=true) or the real
account later. With no connection string it falls back to managed identity.
"""

from __future__ import annotations

from src.config import Settings


class AzureBlobStore:
    def __init__(self, settings: Settings):
        from azure.storage.blob import BlobServiceClient

        if settings.blob_conn:
            self.service = BlobServiceClient.from_connection_string(settings.blob_conn)
        else:
            from azure.identity import DefaultAzureCredential

            account_url = (settings.blob_conn or "").split(";")[0]
            self.service = BlobServiceClient(
                account_url=account_url or "https://127.0.0.1:10000/devstoreaccount1",
                credential=DefaultAzureCredential(),
            )
        self.container = settings.blob_container
        try:
            self.service.create_container(self.container)
        except Exception:
            pass

    def put(self, name: str, data: bytes) -> str:
        blob = self.service.get_blob_client(container=self.container, blob=name)
        blob.upload_blob(data, overwrite=True)
        return blob.url

    def get(self, name: str) -> bytes:
        blob = self.service.get_blob_client(container=self.container, blob=name)
        return blob.download_blob().readall()
