"""Candidate domain rules: input validation and TEMP ID generation.

Pure standard library - no database, cloud SDK or framework imports.
"""

from __future__ import annotations

import re
import secrets

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MOBILE_RE = re.compile(r"^\d{10}$")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I

REQUIRED_FIELDS = ("name", "mobile", "email", "client", "hiringType", "position")
EXPERIENCE_LEVELS = ("fresher", "experienced", "consultant", "overseas", "employer_without_pf")
SLA_PROFILES = ("STANDARD", "FAST_TRACK", "EXPRESS")


def validate_new_candidate(payload: dict) -> list[str]:
    """Return a list of human-readable validation errors (empty when valid)."""
    errors: list[str] = []
    for name in REQUIRED_FIELDS:
        if not str(payload.get(name) or "").strip():
            errors.append(f"Missing field: {name}")
    email = str(payload.get("email") or "").strip()
    if email and not EMAIL_RE.match(email):
        errors.append("Invalid email address")
    mobile = str(payload.get("mobile") or "").strip()
    if mobile and not MOBILE_RE.match(mobile):
        errors.append("Mobile must be 10 digits")
    level = payload.get("experienceLevel")
    if level and str(level).strip().lower() not in EXPERIENCE_LEVELS:
        errors.append(f"experienceLevel must be one of: {', '.join(EXPERIENCE_LEVELS)}")
    profile = payload.get("slaProfile")
    if profile and str(profile).strip().upper() not in SLA_PROFILES:
        errors.append(f"slaProfile must be one of: {', '.join(SLA_PROFILES)}")
    return errors


def new_candidate_id() -> str:
    """TEMP ID format used across the candidate lifecycle: TS-XXXXXXXX."""
    return "TS-" + "".join(secrets.choice(ALPHABET) for _ in range(8))
