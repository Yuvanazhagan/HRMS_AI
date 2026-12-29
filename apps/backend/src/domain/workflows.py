"""Pure domain rules for the HR workflow modules.

Covers:
  * required preboarding document checklist per experience level
  * document review actions + status transitions
  * sequential approval levels + decision actions
  * workspace settings validation
  * candidate workflow status derivation
  * report CSV rendering

No database or framework imports here so it stays unit-testable.
"""

from __future__ import annotations

import csv
import io
import re
from typing import Any

# --------------------------------------------------------------------------- documents

DOC_TYPE_LABELS: dict[str, str] = {
    "pan_card": "PAN Card",
    "aadhaar": "Aadhaar Card",
    "resume": "Resume / CV",
    "education": "Education Certificate",
    "address_proof": "Address Proof",
    "passport_photo": "Passport Photo",
    "bgv_form": "BGV Form",
    "experience_letter": "Experience Letter",
    "relieving_letter": "Relieving Letter",
    "payslip": "Salary Slip",
    "offer_letter": "Offer Letter",
    "other": "Other Document",
}

BASE_DOC_TYPES: tuple[str, ...] = (
    "pan_card",
    "aadhaar",
    "resume",
    "education",
    "address_proof",
    "passport_photo",
    "bgv_form",
)

EXPERIENCE_DOC_RULES: dict[str, tuple[str, ...]] = {
    "experienced": ("experience_letter", "relieving_letter", "payslip"),
    "consultant": ("experience_letter",),
    "overseas": ("experience_letter",),
    "employer_without_pf": ("experience_letter", "payslip"),
}


def required_doc_types(experience_level: str | None) -> list[str]:
    """Required document types for a candidate based on experience level."""
    level = (experience_level or "").strip().lower()
    extras = EXPERIENCE_DOC_RULES.get(level, ())
    return [*BASE_DOC_TYPES, *extras]


def doc_label(doc_type: str) -> str:
    return DOC_TYPE_LABELS.get(doc_type, doc_type.replace("_", " ").title())


DOCUMENT_ACTIONS: dict[str, dict[str, Any]] = {
    "MARK_RECEIVED": {"new_status": "REVIEW", "from": {"STAGED", "CLARIFY"}, "require_note": False},
    "VERIFY": {"new_status": "VERIFIED", "from": {"REVIEW", "VALIDATING"}, "require_note": False},
    "REQUEST_CLARIFICATION": {
        "new_status": "CLARIFY",
        "from": {"STAGED", "REVIEW", "VALIDATING"},
        "require_note": True,
    },
    "REJECT": {
        "new_status": "REJECTED",
        "from": {"STAGED", "CLARIFY", "REVIEW", "VALIDATING"},
        "require_note": True,
    },
    "REOPEN": {"new_status": "REVIEW", "from": {"CLARIFY", "REJECTED", "VERIFIED"}, "require_note": False},
}


def document_action(action: str, current_status: str, note: str | None = None) -> tuple[str | None, str | None, int]:
    """Return ``(new_status, error, http_status)`` for a document review action."""
    normalized = str(action or "").strip().upper()
    rule = DOCUMENT_ACTIONS.get(normalized)
    if rule is None:
        return None, f"Unknown document action: {action!r}", 400

    current = str(current_status or "").strip().upper()
    clean_note = str(note or "").strip()
    if rule["require_note"] and not clean_note:
        return None, "A note is required for this action.", 400

    if current not in rule["from"]:
        readable = normalized.replace("_", " ").lower()
        return None, f"Cannot {readable} a document that is currently {current}.", 409

    return rule["new_status"], None, 200


def stored_document_note(new_status: str, note: str | None) -> str | None:
    """Only clarification / rejection keep a reviewer note on the document."""
    clean = str(note or "").strip()
    if not clean:
        return None
    return clean if new_status in {"CLARIFY", "REJECTED"} else None


def candidate_document_submission(current_status: str) -> tuple[bool, str | None, int]:
    """Return ``(allowed, error, http_status)`` for a candidate document upload.

    Candidates can submit a new file at any active stage — including while the
    current version is under HR review or already verified. Re-uploading a
    submitted document bumps its version and moves it back to REVIEW.
    """
    current = str(current_status or "").strip().upper()
    if current in {"STAGED", "CLARIFY", "REJECTED", "REVIEW", "VALIDATING", "VERIFIED"}:
        return True, None, 200
    return False, f"Cannot submit a document that is currently {current}.", 409


# --------------------------------------------------------------------------- approvals

APPROVAL_PLAN: tuple[dict[str, Any], ...] = (
    {
        "level": 1,
        "levelName": "Hiring Manager",
        "ownerRole": "hiring_manager",
        "ruleReason": "Default approval matrix - level 1",
    },
    {
        "level": 2,
        "levelName": "Business Head",
        "ownerRole": "business_head",
        "ruleReason": "Default approval matrix - level 2",
    },
    {
        "level": 3,
        "levelName": "Vice President",
        "ownerRole": "vice_president",
        "ruleReason": "Default approval matrix - level 3",
    },
)

APPROVAL_ACTIONS: dict[str, dict[str, Any]] = {
    "APPROVE": {"new_status": "APPROVED", "from": {"PENDING"}, "require_note": False},
    "REJECT": {"new_status": "REJECTED", "from": {"PENDING"}, "require_note": False},
    "RETURN": {"new_status": "RETURNED", "from": {"PENDING"}, "require_note": True},
    "REOPEN": {"new_status": "PENDING", "from": {"REJECTED", "RETURNED"}, "require_note": False},
}


def approval_plan() -> tuple[dict[str, Any], ...]:
    return APPROVAL_PLAN


def approval_plan_item(level: int) -> dict[str, Any] | None:
    return next((item for item in APPROVAL_PLAN if item["level"] == level), None)


def next_approval_level(level: int) -> dict[str, Any] | None:
    return approval_plan_item(level + 1)


def approval_action(
    action: str, current_status: str, comment: str | None = None
) -> tuple[str | None, str | None, str | None, int]:
    """Return ``(new_status, decision, error, http_status)`` for an approval action."""
    normalized = str(action or "").strip().upper()
    rule = APPROVAL_ACTIONS.get(normalized)
    if rule is None:
        return None, None, f"Unknown approval action: {action!r}", 400

    current = str(current_status or "").strip().upper()
    clean_comment = str(comment or "").strip()
    if rule["require_note"] and not clean_comment:
        return None, None, "A comment is required when returning an approval.", 400

    if current not in rule["from"]:
        readable = normalized.lower()
        return None, None, f"Cannot {readable} an approval that is currently {current}.", 409

    new_status = rule["new_status"]
    decision = None if new_status == "PENDING" else new_status
    return new_status, decision, None, 200


# --------------------------------------------------------------------------- workflow state

def derive_workflow_state(docs: dict[str, int], approvals: dict[str, int]) -> tuple[str, str]:
    """Derive candidate ``(status, stage)`` from document and approval counters."""
    docs_total = int(docs.get("total") or 0)
    docs_staged = int(docs.get("staged") or 0)
    docs_verified = int(docs.get("verified") or 0)
    approvals_total = int(approvals.get("total") or 0)
    approvals_approved = int(approvals.get("approved") or 0)

    if docs_total == 0:
        return "Draft", "Candidate Created"

    if docs_staged == docs_total and approvals_approved == 0:
        return "Draft", "Candidate Created"

    if docs_verified == docs_total:
        if approvals_total == 0 or approvals_approved == approvals_total:
            return "Completed", "Ready to Join"
        return "In Progress", "Approval Workflow"

    return "In Progress", "Document Review"


# --------------------------------------------------------------------------- settings

SETTINGS_DEFAULTS: dict[str, Any] = {
    "workspaceName": "TechStar Preboarding",
    "hrTeamName": "HR Team",
    "hrContactName": "Ravi",
    "hrContactEmail": "hr@techstar.ai",
    "timezone": "Asia/Kolkata",
    "defaultLocation": "Hyderabad",
    "joiningCutoff": "18:00",
    "defaultSlaProfile": "STANDARD",
    "notifyEmail": True,
    "notifyApprovals": True,
    "notifyDocuments": True,
    "notifyWeeklyDigest": False,
}

SETTINGS_OPTIONS: dict[str, list[str]] = {
    "timezone": [
        "Asia/Kolkata",
        "Asia/Dubai",
        "UTC",
        "Europe/London",
        "America/New_York",
    ],
    "defaultSlaProfile": ["STANDARD", "FAST_TRACK", "EXPRESS"],
}

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

_SETTINGS_TEXT_LIMITS: dict[str, tuple[str, int, int]] = {
    "workspaceName": ("Workspace name", 2, 60),
    "hrTeamName": ("HR team name", 2, 60),
    "hrContactName": ("HR contact name", 2, 80),
    "hrContactEmail": ("HR contact email", 5, 120),
    "defaultLocation": ("Default location", 2, 80),
}

_BOOL_SETTINGS = (
    "notifyEmail",
    "notifyApprovals",
    "notifyDocuments",
    "notifyWeeklyDigest",
)


def validate_settings(payload: Any, base: dict[str, Any] | None = None) -> tuple[dict[str, Any] | None, list[str]]:
    """Merge ``payload`` over ``base`` / defaults and validate. Returns ``(value, errors)``."""
    if not isinstance(payload, dict):
        return None, ["Invalid JSON body"]

    merged: dict[str, Any] = {**(base or SETTINGS_DEFAULTS)}
    for key in SETTINGS_DEFAULTS:
        if key in payload:
            merged[key] = payload[key]

    errors: list[str] = []

    for key, (label, min_len, max_len) in _SETTINGS_TEXT_LIMITS.items():
        value = merged.get(key)
        if not isinstance(value, str):
            errors.append(f"{label} must be text.")
            continue
        cleaned = value.strip()
        if len(cleaned) < min_len or len(cleaned) > max_len:
            errors.append(f"{label} must be between {min_len} and {max_len} characters.")
        merged[key] = cleaned

    email = merged.get("hrContactEmail")
    if isinstance(email, str) and email and not _EMAIL_RE.match(email):
        errors.append("HR contact email must be a valid email address.")

    timezone = merged.get("timezone")
    if not isinstance(timezone, str) or timezone not in SETTINGS_OPTIONS["timezone"]:
        errors.append("Timezone must be one of: " + ", ".join(SETTINGS_OPTIONS["timezone"]) + ".")

    cutoff = merged.get("joiningCutoff")
    if not isinstance(cutoff, str) or not _TIME_RE.match(cutoff.strip()):
        errors.append("Joining cutoff must be in HH:MM 24-hour format.")
    elif isinstance(cutoff, str):
        merged["joiningCutoff"] = cutoff.strip()

    sla = merged.get("defaultSlaProfile")
    if not isinstance(sla, str) or sla not in SETTINGS_OPTIONS["defaultSlaProfile"]:
        errors.append(
            "Default SLA profile must be one of: "
            + ", ".join(SETTINGS_OPTIONS["defaultSlaProfile"])
            + "."
        )

    for key in _BOOL_SETTINGS:
        if not isinstance(merged.get(key), bool):
            errors.append(f"{key} must be true or false.")

    if errors:
        return None, errors
    return merged, []


# --------------------------------------------------------------------------- reports

REPORT_RANGES: tuple[str, ...] = ("30d", "month", "all")


def normalize_report_range(value: str | None) -> str:
    key = str(value or "all").strip().lower()
    return key if key in REPORT_RANGES else "all"


def build_candidates_csv(rows: list[dict[str, Any]]) -> str:
    """Render candidate workflow rows as a CSV export."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(
        [
            "Candidate ID",
            "Candidate Name",
            "Email",
            "Mobile",
            "Client",
            "Hiring Type",
            "Position",
            "Stage",
            "Status",
            "Documents Verified",
            "Documents Total",
            "Approvals Approved",
            "Approvals Total",
            "Created Date",
        ]
    )
    for row in rows:
        created = row.get("created_at")
        if hasattr(created, "strftime"):
            created_text = created.strftime("%d %b %Y")
        else:
            created_text = str(created or "")
        writer.writerow(
            [
                row.get("id", ""),
                row.get("name", ""),
                row.get("email", ""),
                row.get("mobile", ""),
                row.get("client", ""),
                row.get("hiring_type", ""),
                row.get("position", ""),
                row.get("stage", ""),
                row.get("status", ""),
                row.get("documents_verified", 0),
                row.get("documents_total", 0),
                row.get("approvals_approved", 0),
                row.get("approvals_total", 0),
                created_text,
            ]
        )
    return buffer.getvalue()
