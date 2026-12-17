"""Merging several files into one logical document.

An Aadhaar arrives as front + back. Front carries name/DOB/gender, the back
carries the address. Validating each file separately would fail both. This
module combines them before validation, so the profile sees one document.

Pure domain logic: no I/O, no cloud SDK.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import replace

from .models import ExtractedField, ExtractionResult


def _rank(f: ExtractedField) -> tuple[int, float]:
    """Prefer a real value over a null, then higher confidence."""
    return (1 if (f.value or "").strip() else 0, f.confidence)


def merge_extractions(results: list[ExtractionResult]) -> ExtractionResult:
    if not results:
        raise ValueError("merge_extractions needs at least one result")
    if len(results) == 1:
        only = results[0]
        return replace(
            only,
            attachments=1,
            source_docs=only.source_docs or [only.doc_id],
            low_confidence=any(f.review_required for f in only.fields),
        )

    best: dict[str, ExtractedField] = {}
    for r in results:
        for f in r.fields:
            current = best.get(f.name)
            if current is None or _rank(f) > _rank(current):
                best[f.name] = f

    types = [r.document_type for r in results if r.document_type and r.document_type != "other"]
    document_type = Counter(types).most_common(1)[0][0] if types else "other"

    fields = sorted(best.values(), key=lambda f: f.name)
    return ExtractionResult(
        doc_id=results[0].doc_id,
        filename=" + ".join(r.filename for r in results),
        document_type=document_type,
        fields=fields,
        text_chars=sum(r.text_chars for r in results),
        low_confidence=any(f.review_required for f in fields),
        attachments=len(results),
        source_docs=[r.doc_id for r in results],
    )
