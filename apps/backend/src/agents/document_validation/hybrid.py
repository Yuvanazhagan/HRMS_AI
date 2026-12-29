"""Hybrid AI analyzer: OpenCode API (Mistral Large 4 vision -> DeepSeek V4.1 Flash).

Runs after the local deterministic tools through the
``LocalDocumentValidationAgent(analyzer=...)`` hook:

  1. Image uploads: Mistral Large 4 reads the image to plain text.
     PDFs with embedded text reuse the local text extraction (no vision call);
     scanned PDFs without embedded text need a JPG/PNG for AI reading.
  2. DeepSeek V4.1 Flash validates the text against the expected document type
     and the candidate, returning structured JSON with field-level and overall
     confidence.

The AI result is additive. The agent only lets AI checks refine local checks
whose status is ``warn`` or ``skipped`` (for example an image the local parser
cannot read) - a deterministic pass or failure is never overwritten. Any
network error or malformed answer degrades gracefully to the local rules.
"""

from __future__ import annotations

import time
from typing import Any

from src.agents.document_validation import scoring
from src.agents.document_validation.agent import CHECK_WEIGHTS, ValidationInput

AI_CHECK_ID = "ai_validation"
AI_CHECK_LABEL = "AI content validation"
AI_CHECK_WEIGHT = 25
AI_HIGH_MIN = 0.85
AI_MEDIUM_MIN = 0.60
AI_MODE = "hybrid-opencode"
MAX_AI_FIELDS = 15

_NAME_STATUS = {
    "match": "pass",
    "mismatch": "fail",
    "partial": "warn",
    "not_found": "warn",
}


def _clamp_confidence(value: Any, default: float = 0.0) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    if number != number:  # NaN
        return default
    return max(0.0, min(1.0, number))


def _shorten(value: Any, limit: int = 240) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _ai_status(confidence: float) -> str:
    if confidence >= AI_HIGH_MIN:
        return "pass"
    if confidence >= AI_MEDIUM_MIN:
        return "warn"
    return "fail"


def _ai_cap(confidence: float) -> int | None:
    """Keep the overall confidence band aligned with the AI confidence band."""
    if confidence >= AI_HIGH_MIN:
        return None
    if confidence >= AI_MEDIUM_MIN:
        return 84  # MEDIUM ceiling
    return 59  # LOW ceiling


class OpenCodeHybridAnalyzer:
    """Callable analyzer for ``LocalDocumentValidationAgent(analyzer=...)``."""

    def __init__(
        self,
        client: Any,
        *,
        vision_model: str | None = None,
        validation_model: str | None = None,
    ):
        self.client = client
        self.vision_model = vision_model or getattr(client, "vision_model", "mistral-large-4")
        self.validation_model = validation_model or getattr(
            client, "validation_model", "deepseek-v4.1-flash"
        )

    def __call__(self, payload: ValidationInput, info: dict[str, Any]) -> dict[str, Any]:
        started = time.monotonic()
        ai: dict[str, Any] = {
            "used": False,
            "visionModel": self.vision_model,
            "validationModel": self.validation_model,
            "visionUsed": False,
        }
        models = {"vision": self.vision_model, "validation": self.validation_model}

        kind = str(info.get("detectedKind") or "")
        text = str(info.get("text") or "").strip()

        if kind in ("missing", "unknown") or (kind == "image" and not payload.file_bytes):
            ai["reason"] = "no-file"
            ai["message"] = "No readable file content to send to AI."
            return {"checks": [], "ai": ai}

        # 1) Image reading - Mistral Large 4 vision (images only on OpenCode API).
        if kind == "image":
            try:
                text, usage = self.client.read_image(
                    filename=payload.filename,
                    data=payload.file_bytes or b"",
                    content_type=payload.content_type,
                    doc_label=payload.doc_label,
                )
            except Exception as exc:  # noqa: BLE001 - AI must never block an upload
                ai["error"] = _shorten(f"Vision reading failed: {exc}", 300)
                return {"checks": [], "ai": ai}
            ai["visionUsed"] = True
            if isinstance(usage, dict) and usage.get("costUsd") is not None:
                ai["visionCostUsd"] = usage["costUsd"]

        if not text:
            ai["reason"] = "no-text"
            if kind == "pdf":
                ai["message"] = (
                    "PDF has no embedded text - upload a JPG/PNG for AI image reading."
                )
            else:
                ai["message"] = "No readable text to validate."
            return {"checks": [], "ai": ai}

        # 2) Validation - DeepSeek V4.1 Flash structured output.
        try:
            data, usage = self.client.validate_text(
                doc_type=payload.doc_type,
                doc_label=payload.doc_label,
                text=text,
                candidate_name=payload.candidate_name,
                filename=payload.filename,
            )
            if not isinstance(data, dict):
                raise ValueError("validation model returned a non-object JSON value")
        except Exception as exc:  # noqa: BLE001 - fall back to local rules
            ai["error"] = _shorten(f"AI validation failed: {exc}", 300)
            return {"checks": [], "ai": ai}

        # 3) Normalise the model output before it touches the score.
        matches_type = bool(data.get("document_matches_type"))
        type_evidence = _shorten(data.get("type_evidence"), 220)
        name_match = str(data.get("candidate_name_match") or "not_found").strip().lower()
        if name_match not in _NAME_STATUS:
            name_match = "not_found"
        candidate_evidence = _shorten(data.get("candidate_evidence"), 220)
        confidence = round(_clamp_confidence(data.get("confidence"), 0.0), 4)
        issues = [
            _shorten(item, 180)
            for item in (data.get("issues") or [])
            if str(item or "").strip()
        ][:8]
        summary = _shorten(data.get("summary"), 240)

        fields: list[dict[str, Any]] = []
        for item in (data.get("fields") or [])[:MAX_AI_FIELDS]:
            if not isinstance(item, dict):
                continue
            name = _shorten(item.get("name"), 60)
            value = _shorten(item.get("value"), 200)
            if not name and not value:
                continue
            fields.append(
                {
                    "name": name,
                    "value": value,
                    "confidence": round(_clamp_confidence(item.get("confidence"), 0.0), 4),
                }
            )

        doc_label = payload.doc_label or payload.doc_type.replace("_", " ").title()
        if matches_type:
            type_message = (
                f"AI verified {doc_label} content: {type_evidence}."
                if type_evidence
                else f"AI verified {doc_label} content."
            )
        else:
            type_message = (
                f"AI: content does not look like {doc_label} - {type_evidence}."
                if type_evidence
                else f"AI: content does not look like {doc_label}."
            )

        name_status = _NAME_STATUS[name_match]
        fallback_name_messages = {
            "match": "candidate name matches the document.",
            "mismatch": "candidate name in the document does not match.",
            "partial": "only part of the candidate name was found in the document.",
            "not_found": "candidate name was not found in the document text.",
        }
        name_message = f"AI: {candidate_evidence or fallback_name_messages[name_match]}"

        confidence_pct = int(round(confidence * 100))
        issue_text = (" Issues: " + "; ".join(issues)) if issues else ""
        ai_message = (
            f"AI validation confidence {confidence_pct}%"
            + (f" - {summary}" if summary else "")
            + issue_text
        )

        ai_check = scoring.make_check(
            AI_CHECK_ID,
            AI_CHECK_LABEL,
            _ai_status(confidence),
            ai_message,
            weight=AI_CHECK_WEIGHT,
        )
        ai_check["credit"] = confidence
        cap = _ai_cap(confidence)
        if cap is not None:
            ai_check["cap"] = cap

        checks = [
            scoring.make_check(
                "document_type_match",
                "Document content",
                "pass" if matches_type else "fail",
                type_message,
                weight=CHECK_WEIGHTS["document_type_match"],
            ),
            scoring.make_check(
                "candidate_match",
                "Candidate match",
                name_status,
                name_message,
                weight=CHECK_WEIGHTS["candidate_match"],
            ),
            ai_check,
        ]

        ai.update(
            {
                "used": True,
                "confidence": confidence,
                "documentMatchesType": matches_type,
                "candidateNameMatch": name_match,
                "fields": fields,
                "issues": issues,
                "summary": summary,
                "extractedTextChars": len(text),
                "latencyMs": int((time.monotonic() - started) * 1000),
            }
        )
        if isinstance(usage, dict) and usage.get("costUsd") is not None:
            ai["validationCostUsd"] = usage["costUsd"]

        return {"checks": checks, "ai": ai, "mode": AI_MODE, "models": models}
