"""Deterministic confidence scoring for the local document validation agent.

Pure functions only: no database, framework or AI service imports so the scoring
rules stay easy to unit-test and tune.
"""

from __future__ import annotations

from typing import Any

BAND_HIGH_MIN = 85
BAND_MEDIUM_MIN = 60

CHECK_PASS = "pass"
CHECK_WARN = "warn"
CHECK_FAIL = "fail"
CHECK_SKIPPED = "skipped"

VALID_STATUSES = (CHECK_PASS, CHECK_WARN, CHECK_FAIL, CHECK_SKIPPED)
_STATUS_CREDIT: dict[str, float] = {
    CHECK_PASS: 1.0,
    CHECK_WARN: 0.5,
    CHECK_FAIL: 0.0,
}

BAND_LABELS: dict[str, str] = {"HIGH": "High", "MEDIUM": "Medium", "LOW": "Low"}


def make_check(
    check_id: str, label: str, status: str, message: str, weight: int
) -> dict[str, Any]:
    """Build a single validation check entry."""
    if status not in VALID_STATUSES:
        raise ValueError(f"Unknown check status: {status!r}")
    return {
        "id": check_id,
        "label": label,
        "status": status,
        "weight": int(weight),
        "message": str(message or "").strip(),
    }


def band_for_score(score: int) -> str:
    if score >= BAND_HIGH_MIN:
        return "HIGH"
    if score >= BAND_MEDIUM_MIN:
        return "MEDIUM"
    return "LOW"


def score_checks(checks: list[dict[str, Any]]) -> dict[str, Any]:
    """Turn check results into a 0-100 weighted confidence score and recommendation.

    - pass earns full weight, warn earns half, fail earns zero.
    - skipped checks are excluded and the remaining weights are re-normalised.
    """
    applicable = [c for c in checks if c.get("status") != CHECK_SKIPPED]
    total_weight = sum(int(c.get("weight") or 0) for c in applicable)
    if total_weight <= 0:
        score = 0
    else:
        earned = sum(
            int(c.get("weight") or 0) * _STATUS_CREDIT.get(str(c.get("status")), 0.0)
            for c in applicable
        )
        score = max(0, min(100, int(round(100 * earned / total_weight))))

    # Guardrails: some failures should never read as "high confidence".
    failed_ids = {str(c.get("id")) for c in checks if c.get("status") == CHECK_FAIL}
    if "file_present" in failed_ids:
        score = 0
    if "file_format" in failed_ids:
        score = min(score, BAND_MEDIUM_MIN - 1)  # caps to LOW
    elif "duplicate_check" in failed_ids:
        score = min(score, 69)  # caps to MEDIUM

    band = band_for_score(score)
    if band == "HIGH":
        verdict = "LIKELY_VALID"
        suggested_action = "VERIFY"
        summary = (
            f"AI pre-check looks good ({score}% confidence). "
            "Ready for HR verification — HR makes the final decision."
        )
    elif band == "MEDIUM":
        verdict = "HR_REVIEW"
        suggested_action = "MANUAL_REVIEW"
        summary = (
            f"AI pre-check needs a closer look ({score}% confidence). "
            "Manual HR review is recommended."
        )
    else:
        verdict = "LIKELY_CLARIFY"
        suggested_action = "REQUEST_CLARIFICATION"
        summary = (
            f"Low AI confidence ({score}%). Review the checks below and consider "
            "requesting clarification or a re-upload."
        )

    reasons = [
        str(c.get("message") or "")
        for c in checks
        if c.get("status") in (CHECK_WARN, CHECK_FAIL) and c.get("message")
    ]

    return {
        "score": score,
        "band": band,
        "bandLabel": BAND_LABELS[band],
        "verdict": verdict,
        "suggestedAction": suggested_action,
        "summary": summary,
        "reasons": reasons,
    }
