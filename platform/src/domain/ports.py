"""Ports. The only thing business logic is allowed to depend on.

Adapters implement these; the registry decides which implementation is wired.
Domain code imports from here and nothing else.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable


@runtime_checkable
class DocumentStore(Protocol):
    def put(self, name: str, data: bytes) -> str:
        """Persist a document, return a stable reference (url or path)."""

    def get(self, name: str) -> bytes: ...


@runtime_checkable
class Notifier(Protocol):
    def send(self, to: str, subject: str, body: str) -> str:
        """Send a notification, return a provider message id."""


@runtime_checkable
class AiClient(Protocol):
    def ocr(self, filename: str, data: bytes) -> str:
        """Return plain text for a document. Raises if unsupported."""

    def extract_fields(self, text: str, filename: str) -> dict:
        """Return {'document_type': str, 'fields': [{name,value,confidence,page}]}."""


@runtime_checkable
class EventLog(Protocol):
    def append(self, event_type: str, payload: dict) -> None: ...


@runtime_checkable
class DocumentIndex(Protocol):
    """Content-hash index used for duplicate detection."""

    def seen(self, doc_hash: str) -> str | None:
        """Return the doc_id that first had this hash, or None."""

    def remember(self, doc_hash: str, doc_id: str, filename: str) -> None: ...
