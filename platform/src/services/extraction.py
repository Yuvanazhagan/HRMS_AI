"""A2 Document Intelligence pipeline, plus the A3 validation pass.

No Azure SDK is imported here. Everything arrives through ports, so this file
is identical in local and Azure mode.

Two behaviours that matter for real preboarding uploads:

1. Duplicate detection runs *before* OCR. A re-uploaded file costs nothing and
   never reaches the model.
2. A logical document may be several files (Aadhaar front + back). They are
   extracted separately, merged, then validated once with the real attachment
   count, so "back uploaded" is a meaningful check.
"""

from __future__ import annotations

import hashlib
import uuid
from typing import Any

from src.domain import rules
from src.domain.merge import merge_extractions
from src.domain.models import ExtractedField, ExtractionResult, Provenance, RuleResult

REVIEW_THRESHOLD = 0.60


def _doc_id() -> str:
    return uuid.uuid4().hex[:12]


def _build_result(doc_id: str, filename: str, text: str, payload: dict, ai) -> ExtractionResult:
    model = getattr(getattr(ai, "s", None), "model_fast", "unknown")
    fields: list[ExtractedField] = []
    for item in payload.get("fields", []):
        raw = item.get("value")
        confidence = float(item.get("confidence") or 0.0)
        fields.append(
            ExtractedField(
                name=str(item.get("name", "")).strip(),
                value=None if raw in ("", None) else str(raw).strip(),
                confidence=confidence,
                provenance=Provenance(
                    source_doc_id=doc_id,
                    model_version=model,
                    page=item.get("page"),
                ),
                # A field the document does not contain is not "low confidence".
                review_required=raw not in (None, "") and confidence < REVIEW_THRESHOLD,
            )
        )
    return ExtractionResult(
        doc_id=doc_id,
        filename=filename,
        document_type=payload.get("document_type") or "other",
        fields=fields,
        text_chars=len(text),
        low_confidence=any(f.review_required for f in fields),
    )


def _extract_one(filename: str, data: bytes, *, ai, store, events) -> ExtractionResult:
    doc_id = _doc_id()
    ref = store.put(f"inbox/{doc_id}/{filename}", data)
    events.append("document.received", {"doc_id": doc_id, "filename": filename, "ref": ref})

    text = ai.read_text(filename, data)
    events.append("document.text_extracted", {"doc_id": doc_id, "chars": len(text)})

    payload = ai.extract_fields(text, filename)
    result = _build_result(doc_id, filename, text, payload, ai)

    events.append(
        "document.extracted",
        {
            "doc_id": doc_id,
            "document_type": result.document_type,
            "field_count": len(result.fields),
            "low_confidence": result.low_confidence,
        },
    )
    return result


def run_document_set(
    files: list[tuple[str, bytes]],
    *,
    ai,
    store,
    events,
    index=None,
    document_type_hint: str | None = None,
) -> dict[str, Any]:
    """Extract and validate one logical document, supplied as one or more files."""
    if not files:
        raise ValueError("no files supplied")

    hashed = [(name, data, hashlib.sha256(data).hexdigest()) for name, data in files]

    duplicate_of: str | None = None
    skipped: list[str] = []
    if index is not None:
        kept = []
        for name, data, digest in hashed:
            prior = index.seen(digest)
            if prior:
                skipped.append(name)
                duplicate_of = duplicate_of or prior
                events.append("document.duplicate", {"filename": name, "duplicate_of": prior})
            else:
                kept.append((name, data, digest))
        hashed = kept

        if not hashed:
            # everything was a duplicate: no model call, no storage, just say so
            return {
                "extraction": None,
                "validation": [
                    RuleResult("DUPLICATE", False, f"already uploaded as {duplicate_of}").to_dict()
                ],
                "duplicate": {"is_duplicate": True, "of_doc_id": duplicate_of, "skipped": skipped},
                "needs_review": True,
            }

    results = [_extract_one(name, data, ai=ai, store=store, events=events) for name, data, _ in hashed]
    merged = merge_extractions(results)

    values = {f.name: f.value for f in merged.fields}
    mean_conf = sum(f.confidence for f in merged.fields) / len(merged.fields) if merged.fields else 0.0

    checks = [
        r.to_dict()
        for r in rules.validate_document(
            document_type_hint or merged.document_type,
            values,
            text_chars=merged.text_chars,
            mean_confidence=mean_conf,
            attachments=len(hashed),
            doc_hash=hashed[0][2],
        )
    ]

    if index is not None:
        for _, _, digest in hashed:
            index.remember(digest, merged.doc_id, merged.filename)

    needs_review = merged.low_confidence or any(not c["ok"] for c in checks)

    events.append(
        "document.validated",
        {
            "doc_id": merged.doc_id,
            "document_type": merged.document_type,
            "attachments": merged.attachments,
            "failed_rules": [c["code"] for c in checks if not c["ok"]],
        },
    )

    return {
        "extraction": merged.to_dict(),
        "validation": checks,
        "duplicate": {"is_duplicate": False, "of_doc_id": None, "skipped": skipped},
        "needs_review": needs_review,
    }


def run_extraction(
    filename: str,
    data: bytes,
    *,
    ai,
    store,
    events,
    index=None,
    document_type_hint: str | None = None,
) -> dict[str, Any]:
    """Single-file convenience wrapper around run_document_set."""
    return run_document_set(
        [(filename, data)],
        ai=ai,
        store=store,
        events=events,
        index=index,
        document_type_hint=document_type_hint,
    )
