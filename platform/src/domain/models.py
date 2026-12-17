"""Domain types. Standard library only - this package must never import a cloud SDK.

The non-negotiable from the design doc: every agent output is a typed object with
provenance, never free text. That is enforced here by construction.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Provenance:
    source_doc_id: str
    model_version: str
    prompt_version: str = "v1"
    page: int | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_doc_id": self.source_doc_id,
            "page": self.page,
            "model_version": self.model_version,
            "prompt_version": self.prompt_version,
        }


@dataclass
class ExtractedField:
    name: str
    value: str | None
    confidence: float
    provenance: Provenance
    review_required: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "value": self.value,
            "confidence": round(self.confidence, 4),
            "review_required": self.review_required,
            "provenance": self.provenance.to_dict(),
        }


@dataclass
class ExtractionResult:
    doc_id: str
    filename: str
    document_type: str
    fields: list[ExtractedField] = field(default_factory=list)
    text_chars: int = 0
    low_confidence: bool = False
    # A logical document may arrive as several files (Aadhaar front + back)
    attachments: int = 1
    source_docs: list[str] = field(default_factory=list)

    def field(self, name: str) -> ExtractedField | None:
        return next((f for f in self.fields if f.name == name), None)

    def to_dict(self) -> dict[str, Any]:
        return {
            "doc_id": self.doc_id,
            "filename": self.filename,
            "document_type": self.document_type,
            "text_chars": self.text_chars,
            "low_confidence": self.low_confidence,
            "attachments": self.attachments,
            "source_docs": self.source_docs or [self.doc_id],
            "fields": [f.to_dict() for f in self.fields],
        }


@dataclass(frozen=True)
class RuleResult:
    code: str
    ok: bool
    message: str

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "ok": self.ok, "message": self.message}
