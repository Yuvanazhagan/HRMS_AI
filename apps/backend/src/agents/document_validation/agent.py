"""Local, Foundry-style document validation agent.

This mirrors the shape of an Azure AI Foundry agent setup (agent identity +
instructions + tool list + response schema + structured result) but runs fully
in-process with deterministic local tools. No network call, API key or Azure
resource is required, and there is no per-run cost.

An LLM backend (for example the OpenCode hybrid analyzer in ``hybrid.py``:
Mistral Large 4 vision -> DeepSeek V4.1 Flash) can be plugged in through the
optional ``analyzer`` hook on ``LocalDocumentValidationAgent`` without changing
callers. The analyzer can refine uncertain local checks and add AI checks; it
never overrides a deterministic pass/fail and never blocks an upload.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

from src.agents.document_validation import scoring, tools

AGENT_NAME = "techstar-doc-validation"
AGENT_DISPLAY_NAME = "TechStar Document Validation Agent"
AGENT_VERSION = "1.1.0"
AGENT_MODE = "local-rules"

AGENT_INSTRUCTIONS = """You are the TechStar Preboarding document validation agent.
Given a candidate-uploaded document and the candidate's HR record, run local
checks for file signature, readability, document-type content, candidate match
and duplicates. Return a 0-100 weighted confidence score, a band
(HIGH >= 85, MEDIUM >= 60, LOW < 60), per-check reasons and a suggested action
for HR. Never make the final verification decision: HR/TA decides."""

AGENT_TOOLS: tuple[dict[str, str], ...] = (
    {
        "name": "inspect_file",
        "description": "Detect file signature/type, extract PDF/text content and measure image quality.",
    },
    {
        "name": "evaluate_document_type",
        "description": "Check document-type specific content markers (PAN format, Aadhaar digits, photo dimensions, keywords).",
    },
    {
        "name": "match_candidate",
        "description": "Compare the candidate name against the filename and extracted document text.",
    },
    {
        "name": "check_duplicate",
        "description": "Detect whether the same file hash was already submitted for another checklist item.",
    },
    {
        "name": "score_confidence",
        "description": "Combine weighted check results into a 0-100 confidence score, band and suggested HR action.",
    },
)

AGENT_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": [
        "agent",
        "score",
        "band",
        "bandLabel",
        "verdict",
        "suggestedAction",
        "summary",
        "checks",
        "reasons",
        "file",
        "completedAt",
    ],
    "properties": {
        "agent": {"type": "object"},
        "score": {"type": "integer", "minimum": 0, "maximum": 100},
        "band": {"type": "string", "enum": ["HIGH", "MEDIUM", "LOW"]},
        "bandLabel": {"type": "string"},
        "verdict": {"type": "string", "enum": ["LIKELY_VALID", "HR_REVIEW", "LIKELY_CLARIFY"]},
        "suggestedAction": {"type": "string"},
        "summary": {"type": "string"},
        "checks": {"type": "array"},
        "reasons": {"type": "array", "items": {"type": "string"}},
        "file": {"type": "object"},
        "completedAt": {"type": "string"},
    },
}

# Declarative spec in the same spirit as a Foundry agent definition.
AGENT_SPEC: dict[str, Any] = {
    "name": AGENT_NAME,
    "displayName": AGENT_DISPLAY_NAME,
    "version": AGENT_VERSION,
    "mode": AGENT_MODE,
    "description": "Local rules-based pre-check for candidate-uploaded preboarding documents.",
    "instructions": AGENT_INSTRUCTIONS,
    "tools": list(AGENT_TOOLS),
    "responseSchema": AGENT_RESPONSE_SCHEMA,
}

# Check weights (total 100). Skipped checks are re-normalised by the scorer.
CHECK_WEIGHTS: dict[str, int] = {
    "file_present": 15,
    "file_format": 15,
    "readability": 15,
    "document_type_match": 25,
    "candidate_match": 20,
    "duplicate_check": 10,
}

CHECK_LABELS: dict[str, str] = {
    "file_present": "File received",
    "file_format": "File format",
    "readability": "Readability & quality",
    "document_type_match": "Document content",
    "candidate_match": "Candidate match",
    "duplicate_check": "Duplicate check",
}


@dataclass
class ValidationInput:
    doc_type: str
    doc_label: str
    filename: str
    file_bytes: bytes | None = None
    content_type: str | None = None
    candidate_name: str = ""
    candidate_email: str = ""
    candidate_mobile: str = ""
    candidate_profile: dict[str, Any] = field(default_factory=dict)
    candidate_note: str | None = None
    # sha256 -> label of another document already holding the same file
    duplicate_labels: dict[str, str] = field(default_factory=dict)


def _file_present_check(info: dict[str, Any]) -> tuple[str, str]:
    if info["detectedKind"] == "missing":
        return "fail", "No file content was attached to this submission."
    return "pass", f"File received ({info['sizeLabel']})."


def _file_format_check(doc_type: str, info: dict[str, Any]) -> tuple[str, str]:
    if info["detectedKind"] == "missing":
        return "fail", "File format cannot be checked without a file."
    doc_key = str(doc_type or "").strip().lower()
    kind = info["detectedKind"]

    if not info["extensionAllowed"]:
        return "fail", "Unsupported file type. Upload a PDF, JPG or PNG file."
    if kind == "unknown":
        return "fail", "File content is not a readable PDF, JPG or PNG."
    if not info["extensionMatches"]:
        return "fail", f"File content does not match its {info['extension'] or 'file'} extension."
    if doc_key == "passport_photo" and kind != "image":
        return "fail", "Passport photo must be uploaded as a JPG or PNG image."
    if info["contentTypeMatches"] is False:
        return "warn", "Declared content type does not match the file content."

    kind_label = "PDF" if kind == "pdf" else "Image"
    return "pass", f"{kind_label} file signature verified."


def _readability_check(info: dict[str, Any]) -> tuple[str, str]:
    kind = info["detectedKind"]
    if kind == "missing":
        return "fail", "Readability cannot be checked without a file."
    if kind == "unknown":
        return "fail", "Unable to read the uploaded file."

    size = int(info.get("sizeBytes") or 0)
    if kind == "text":
        if info.get("textLength", 0) < 20:
            return "fail", "Text file is empty or too short to be readable."
        return "pass", f"Text content is readable ({info['textLength']} characters)."
    if kind == "pdf":
        if size < 512:
            return "fail", "PDF file is too small to contain a readable document."
        if info.get("textLength", 0) == 0:
            return "warn", "PDF has no embedded text — scanned PDFs need visual review."
        return "pass", f"PDF text extracted ({info['textLength']} characters)."
    if kind == "image":
        width, height = info.get("width"), info.get("height")
        if not width or not height:
            return "warn", "Image dimensions could not be read — verify quality manually."
        if min(width, height) < 200:
            return "fail", f"Image resolution is too low ({width}×{height}px). Upload a clearer copy."
        sharpness = info.get("sharpness")
        if sharpness is not None and float(sharpness) < 8.0:
            return "warn", f"Image looks blurry or low-detail (sharpness {sharpness}). Upload a clearer copy."
        return "pass", f"Image quality looks usable ({width}×{height}px)."
    return "fail", "Unsupported file content."


def _duplicate_check(info: dict[str, Any], duplicate_labels: dict[str, str]) -> tuple[str, str]:
    digest = info.get("sha256")
    if not digest:
        return "skipped", "Duplicate check skipped — no file content was attached."
    duplicate_label = (duplicate_labels or {}).get(digest)
    if duplicate_label:
        return "fail", (
            f"Duplicate file: identical content was already submitted for {duplicate_label}."
        )
    return "pass", "No duplicate file found for this candidate."


class LocalDocumentValidationAgent:
    """Runs local checks and returns a structured confidence result."""

    name = AGENT_NAME
    display_name = AGENT_DISPLAY_NAME
    version = AGENT_VERSION
    mode = AGENT_MODE
    spec = AGENT_SPEC

    def __init__(self, analyzer: Callable[[ValidationInput, dict[str, Any]], dict[str, Any]] | None = None):
        # Optional future hook (e.g. a Foundry/LLM analyzer). Unused by default.
        self._analyzer = analyzer

    def run(self, payload: ValidationInput) -> dict[str, Any]:
        completed_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        info = tools.inspect_file(payload.filename, payload.content_type, payload.file_bytes)

        # Tool calls (deterministic, local).
        doc_status, doc_message = tools.evaluate_document_type(
            payload.doc_type, info, payload.filename
        )
        name_status, name_message = tools.match_candidate(
            payload.candidate_name, info, payload.filename
        )
        dup_status, dup_message = _duplicate_check(info, payload.duplicate_labels)

        checks = [
            scoring.make_check(
                "file_present",
                CHECK_LABELS["file_present"],
                *_file_present_check(info),
                weight=CHECK_WEIGHTS["file_present"],
            ),
            scoring.make_check(
                "file_format",
                CHECK_LABELS["file_format"],
                *_file_format_check(payload.doc_type, info),
                weight=CHECK_WEIGHTS["file_format"],
            ),
            scoring.make_check(
                "readability",
                CHECK_LABELS["readability"],
                *_readability_check(info),
                weight=CHECK_WEIGHTS["readability"],
            ),
            scoring.make_check(
                "document_type_match",
                CHECK_LABELS["document_type_match"],
                doc_status,
                doc_message,
                weight=CHECK_WEIGHTS["document_type_match"],
            ),
            scoring.make_check(
                "candidate_match",
                CHECK_LABELS["candidate_match"],
                name_status,
                name_message,
                weight=CHECK_WEIGHTS["candidate_match"],
            ),
            scoring.make_check(
                "duplicate_check",
                CHECK_LABELS["duplicate_check"],
                dup_status,
                dup_message,
                weight=CHECK_WEIGHTS["duplicate_check"],
            ),
        ]

        ai_meta: dict[str, Any] | None = None
        agent_mode = AGENT_MODE
        agent_models: dict[str, str] | None = None
        if self._analyzer is not None:
            try:
                extra = self._analyzer(payload, info)
            except Exception as exc:  # noqa: BLE001 - an AI analyzer must never block an upload
                extra = {"checks": [], "ai": {"used": False, "error": f"analyzer failed: {exc}"[:300]}}
            if isinstance(extra, dict):
                for ai_check in extra.get("checks") or []:
                    if not isinstance(ai_check, dict) or not ai_check.get("id"):
                        continue
                    existing_idx = next(
                        (i for i, c in enumerate(checks) if c.get("id") == ai_check["id"]),
                        None,
                    )
                    if existing_idx is None:
                        checks.append(ai_check)
                    elif checks[existing_idx].get("status") in ("warn", "skipped"):
                        # AI refines an uncertain local check; deterministic pass/fail is kept.
                        merged_check = dict(ai_check)
                        merged_check["weight"] = checks[existing_idx].get(
                            "weight", merged_check.get("weight", 0)
                        )
                        checks[existing_idx] = merged_check
                if isinstance(extra.get("ai"), dict):
                    ai_meta = extra["ai"]
                if ai_meta and ai_meta.get("used"):
                    agent_mode = str(extra.get("mode") or "hybrid-opencode")
                    models = extra.get("models")
                    agent_models = (
                        {str(k): str(v) for k, v in models.items()}
                        if isinstance(models, dict)
                        else None
                    )

        outcome = scoring.score_checks(checks)

        file_summary = {
            "name": info["fileName"],
            "contentType": info["declaredContentType"],
            "sizeBytes": info["sizeBytes"],
            "sizeLabel": info["sizeLabel"],
            "kind": info["detectedKind"],
            "format": info["detectedFormat"],
            "pages": info["pages"],
            "width": info["width"],
            "height": info["height"],
        }

        agent_payload: dict[str, Any] = {
            "name": AGENT_NAME,
            "displayName": AGENT_DISPLAY_NAME,
            "version": AGENT_VERSION,
            "mode": agent_mode,
        }
        if agent_models:
            agent_payload["models"] = agent_models

        result: dict[str, Any] = {
            "agent": agent_payload,
            "score": outcome["score"],
            "band": outcome["band"],
            "bandLabel": outcome["bandLabel"],
            "verdict": outcome["verdict"],
            "suggestedAction": outcome["suggestedAction"],
            "summary": outcome["summary"],
            "checks": checks,
            "reasons": outcome["reasons"],
            "file": file_summary,
            "completedAt": completed_at,
        }
        if ai_meta is not None:
            result["ai"] = ai_meta
        return result
