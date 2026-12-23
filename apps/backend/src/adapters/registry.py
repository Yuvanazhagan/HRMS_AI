"""Provider registry - the single place that knows local from Azure."""

from __future__ import annotations

from functools import lru_cache

from src.config import get_settings


@lru_cache(maxsize=1)
def get_candidate_repo():
    from src.adapters.candidates_repo import PostgresCandidateRepository

    return PostgresCandidateRepository(get_settings().pg_dsn)


@lru_cache(maxsize=1)
def get_workflow_repo():
    from src.adapters.workflows_repo import PostgresWorkflowRepository

    return PostgresWorkflowRepository(get_settings().pg_dsn)


@lru_cache(maxsize=1)
def get_storage():
    s = get_settings()
    if s.storage == "azure":
        from src.adapters.storage.azure_blob import AzureBlobStore

        return AzureBlobStore(s.blob_conn, s.blob_container)
    from src.adapters.storage.local_fs import LocalFileStore

    return LocalFileStore(s.local_store)


@lru_cache(maxsize=1)
def get_email_sender():
    s = get_settings()
    from src.services.email import SmtpEmailSender

    return SmtpEmailSender(
        host=s.smtp_host,
        port=s.smtp_port,
        username=s.smtp_user,
        password=s.smtp_password,
        sender=s.smtp_from,
        use_tls=s.smtp_tls,
        use_ssl=s.smtp_ssl,
    )
