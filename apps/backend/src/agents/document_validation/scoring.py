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


def _check_credit(check: dict[str, Any]) -> float:
    """Credit earned by one check: optional ``credit`` (0..1) else banded status credit."""
    credit = check.get("credit")
    if isinstance(credit, (int, float)) and not isinstance(credit, bool):
        return max(0.0, min(1.0, float(credit)))
    return _STATUS_CREDIT.get(str(check.get("status")), 0.0)


def score_checks(checks: list[dict[str, Any]]) -> dict[str, Any]:
    """Turn check results into a 0-100 weighted confidence score and recommendation.

    - pass earns full weight, warn earns half, fail earns zero.
    - skipped checks are excluded and the remaining weights are re-normalised.
    - a check may carry an optional ``credit`` (0..1) for proportional credit
      (used by the AI validation check so its confidence feeds the score).
    - a check may carry an optional ``cap`` that upper-bounds the final score
      (used to keep the overall band aligned with the AI confidence band).
    """
    applicable = [c for c in checks if c.get("status") != CHECK_SKIPPED]
    total_weight = sum(int(c.get("weight") or 0) for c in applicable)
    if total_weight <= 0:
        score = 0
    else:
        earned = sum(
            int(c.get("weight") or 0) * _check_credit(c)
            for c in applicable
        )
        score = max(0, min(100, int(round(100 * earned / total_weight))))

    # Guardrails: identity mismatches and duplicate files are critical failures
    # and always drop confidence to 0 (Low band -> clarification / re-upload).
    failed_ids = {str(c.get("id")) for c in checks if c.get("status") == CHECK_FAIL}
    identity_failures = sorted(failed_ids & {"candidate_match", "duplicate_check"})
    if "file_present" in failed_ids or identity_failures:
        score = 0
    elif "file_format" in failed_ids:
        score = min(score, BAND_MEDIUM_MIN - 1)  # caps to LOW

    # Optional per-check caps (e.g. AI confidence below HIGH caps the band at MEDIUM).
    for c in checks:
        if c.get("status") == CHECK_SKIPPED:
            continue
        cap = c.get("cap")
        if isinstance(cap, (int, float)) and not isinstance(cap, bool):
            score = min(score, int(cap))

    band = band_for_score(score)
    blocking_checks = [
        c
        for c in checks
        if str(c.get("id")) in {"candidate_match", "duplicate_check"}
        and c.get("status") == CHECK_FAIL
    ]
    if score == 0 and blocking_checks:
        verdict = "LIKELY_CLARIFY"
        suggested_action = "REQUEST_CLARIFICATION"
        detail = " ".join(str(c.get("message") or "").strip() for c in blocking_checks).strip()
        summary = (
            f"AI confidence 0% — critical pre-check failed. {detail} "
            "Request clarification or a re-upload."
        ).strip()
    elif band == "HIGH":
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
