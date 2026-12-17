"""Deterministic validation rules - service S2, feeding agent A3.

Source of truth: "Requirement Gathering.xlsx" -> sheet "AI Document Intelligence".

That sheet defines what to validate *per document type*, so validation is
profile-driven rather than a flat list of checks. A PAN card must not be failed
for lacking a UAN; an Aadhaar must not be failed for lacking a relieving date.

Nothing here calls a model. Same input, same output, always.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime

from .models import RuleResult

MIN_TEXT_CHARS = 40
MIN_CONFIDENCE = 0.60

UAN_RE = re.compile(r"^\d{12}$")
PF_RE = re.compile(r"^[A-Z]{2}/[A-Z]{3}/\d{5}(/\d{3})?(/\d{7})?$")
PAN_RE = re.compile(r"^[A-Z]{5}\d{4}[A-Z]$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")
PHONE_RE = re.compile(r"^(\+?\d{1,3}[\s-]?)?\d{10}$")
GENDERS = {"m", "male", "f", "female", "o", "other", "transgender"}

DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %b %Y", "%d %B %Y")


# --------------------------------------------------------------------------
# profiles - one per doc type in the requirements sheet
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class Profile:
    key: str
    label: str
    required: tuple[str, ...] = ()
    alternatives: dict[str, tuple[str, ...]] = field(default_factory=dict)
    min_chars: int = MIN_TEXT_CHARS


PROFILES: dict[str, Profile] = {
    # PAN: format, readability, image quality, name extraction, duplicates
    "pan": Profile("pan", "PAN Card", required=("pan", "candidate_name")),
    # Aadhaar: front+back uploaded, OCR readable, name, DOB, gender, address
    "aadhaar": Profile(
        "aadhaar", "Aadhaar", required=("candidate_name", "dob", "gender", "address")
    ),
    # Resume: readable, contact details available, experience mentioned
    "resume": Profile(
        "resume",
        "Resume / CV",
        alternatives={
            "contact": ("contact", "email", "phone", "mobile"),
            "experience": ("experience", "total_experience", "work_experience"),
        },
    ),
    # Education: certificate uploaded, legible
    "education": Profile("education", "Education Certificate", min_chars=30),
    # Experience letter: company, employee, joining, relieving
    "experience_letter": Profile(
        "experience_letter",
        "Experience Letter",
        required=("company_name", "employee_name", "joining_date", "relieving_date"),
    ),
    # PF/UAN: the sheet defers to the PF Process tab
    "pf_uan": Profile("pf_uan", "PF / UAN", required=("uan",)),
    # Not in the sheet - carried over from the earlier offer-letter draft
    "offer_letter": Profile(
        "offer_letter", "Offer Letter", required=("candidate_name", "pan", "doj")
    ),
    "other": Profile("other", "Unclassified"),
}

ALIASES = {
    "pan_card": "pan",
    "pan": "pan",
    "aadhaar_card": "aadhaar",
    "aadhar": "aadhaar",
    "aadhaar": "aadhaar",
    "resume": "resume",
    "cv": "resume",
    "education_certificate": "education",
    "degree_certificate": "education",
    "education": "education",
    "experience_letter": "experience_letter",
    "relieving_letter": "experience_letter",
    "pf_uan": "pf_uan",
    "uan": "pf_uan",
    "offer_letter": "offer_letter",
}


def profile_for(document_type: str | None) -> Profile:
    key = (document_type or "").strip().lower()
    key = re.sub(r"[\s\-]+", "_", key)  # "Education Certificate" -> education_certificate
    return PROFILES.get(ALIASES.get(key, key), PROFILES["other"])


# --------------------------------------------------------------------------
# field-level checks
# --------------------------------------------------------------------------
def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    v = value.strip().replace(",", "")
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(v, fmt).date()
        except ValueError:
            continue
    return None


def validate_uan(value: str | None) -> RuleResult:
    if not value:
        return RuleResult("UAN_MISSING", False, "UAN is required before offer release")
    v = re.sub(r"\s", "", value).upper()
    if not UAN_RE.match(v):
        return RuleResult("UAN_FORMAT", False, f"UAN must be 12 digits, got '{value}'")
    return RuleResult("UAN_FORMAT", True, "UAN format valid")


def validate_pf(value: str | None) -> RuleResult:
    if not value:
        return RuleResult("PF_MISSING", False, "PF number is required before onboarding")
    v = value.strip().upper()
    if not PF_RE.match(v):
        return RuleResult("PF_FORMAT", False, f"PF number does not match CC/RO/EST format: '{value}'")
    return RuleResult("PF_FORMAT", True, "PF number format valid")


def validate_pan(value: str | None) -> RuleResult:
    if not value:
        return RuleResult("PAN_MISSING", False, "PAN is required")
    v = re.sub(r"\s", "", value).upper()
    if not PAN_RE.match(v):
        return RuleResult("PAN_FORMAT", False, f"PAN must be AAAAA9999A: '{value}'")
    return RuleResult("PAN_FORMAT", True, "PAN format valid")


def validate_doj(value: str | None, today: date | None = None) -> RuleResult:
    if not value:
        return RuleResult("DOJ_MISSING", False, "Date of joining is required")
    d = _parse_date(value)
    if d is None:
        return RuleResult("DOJ_FORMAT", False, f"Unrecognised date format: '{value}'")
    today = today or date.today()
    if d < today:
        return RuleResult("DOJ_PAST", False, f"Date of joining {d} is in the past")
    return RuleResult("DOJ_FORMAT", True, "Date of joining valid")


def required_fields_present(values: dict[str, str | None], required: tuple[str, ...]) -> list[RuleResult]:
    out = []
    for name in required:
        ok = bool((values.get(name) or "").strip())
        out.append(RuleResult(f"MISSING_{name.upper()}", ok, f"{name} {'present' if ok else 'missing'}"))
    return out


def _present_any(values: dict[str, str | None], names: tuple[str, ...]) -> tuple[bool, str | None]:
    for n in names:
        v = (values.get(n) or "").strip()
        if v:
            return True, v
    return False, None


# --------------------------------------------------------------------------
# document-level checks
# --------------------------------------------------------------------------
def _readability(profile: Profile, text_chars: int) -> RuleResult:
    ok = text_chars >= profile.min_chars
    return RuleResult(
        "READABLE",
        ok,
        f"{text_chars} chars extracted (min {profile.min_chars})" if not ok else f"{text_chars} chars extracted",
    )


def _image_quality(mean_confidence: float) -> RuleResult:
    ok = mean_confidence >= MIN_CONFIDENCE
    return RuleResult(
        "IMAGE_QUALITY",
        ok,
        f"mean extraction confidence {mean_confidence:.2f} (min {MIN_CONFIDENCE:.2f})",
    )


def duplicate_check(doc_hash: str | None, seen_hashes: tuple[str, ...] | list[str]) -> RuleResult:
    if not doc_hash:
        return RuleResult("DUPLICATE", True, "no content hash supplied, duplicate check skipped")
    dup = doc_hash in set(seen_hashes)
    return RuleResult("DUPLICATE", not dup, "duplicate upload detected" if dup else "no duplicate found")


# --------------------------------------------------------------------------
# entry point
# --------------------------------------------------------------------------
def validate_document(
    document_type: str | None,
    values: dict[str, str | None],
    *,
    text_chars: int = 0,
    mean_confidence: float = 1.0,
    attachments: int = 1,
    doc_hash: str | None = None,
    seen_hashes: tuple[str, ...] | list[str] = (),
) -> list[RuleResult]:
    """Validate one document against the profile for its type.

    ``attachments`` is the number of files supplied for this logical document -
    an Aadhaar needs both sides, so a single upload fails AADHAAR_BOTH_SIDES.
    """
    profile = profile_for(document_type)
    results: list[RuleResult] = [_readability(profile, text_chars), _image_quality(mean_confidence)]
    results.append(duplicate_check(doc_hash, seen_hashes))

    # required fields (with tolerant alternatives where the sheet says "available")
    for name in profile.required:
        ok = bool((values.get(name) or "").strip())
        results.append(RuleResult(f"MISSING_{name.upper()}", ok, f"{name} {'present' if ok else 'missing'}"))

    for logical, options in profile.alternatives.items():
        ok, found = _present_any(values, options)
        results.append(
            RuleResult(
                f"MISSING_{logical.upper()}",
                ok,
                f"{logical} {'present' if ok else 'missing'} (looked for {', '.join(options)})",
            )
        )

    # ---- type-specific checks straight off the sheet ----
    if profile.key == "pan":
        results.append(validate_pan(values.get("pan")))
        if not (values.get("candidate_name") or "").strip():
            results.append(RuleResult("NAME_EXTRACTION", False, "name could not be extracted"))

    elif profile.key == "aadhaar":
        both = attachments >= 2
        results.append(
            RuleResult("AADHAAR_BOTH_SIDES", both, "front and back both uploaded" if both else "only one side uploaded")
        )
        dob = _parse_date(values.get("dob"))
        results.append(
            RuleResult("DOB_FORMAT", dob is not None, "DOB parsed" if dob else f"DOB not parseable: {values.get('dob')}")
        )
        g = (values.get("gender") or "").strip().lower()
        results.append(
            RuleResult("GENDER_VALUE", g in GENDERS, f"gender '{g}' {'recognised' if g in GENDERS else 'not recognised'}")
        )

    elif profile.key == "resume":
        _, contact = _present_any(values, profile.alternatives["contact"])
        if contact:
            ok = bool(EMAIL_RE.match(contact) or PHONE_RE.match(re.sub(r"[\s-]", "", contact)))
            results.append(RuleResult("CONTACT_FORMAT", ok, f"contact '{contact}' {'looks valid' if ok else 'is not an email or 10-digit phone'}"))

    elif profile.key == "experience_letter":
        joining = _parse_date(values.get("joining_date"))
        relieving = _parse_date(values.get("relieving_date"))
        if joining and relieving:
            ok = relieving >= joining
            results.append(RuleResult("DATES_ORDER", ok, f"relieving {relieving} {'after' if ok else 'before'} joining {joining}"))

    elif profile.key == "education":
        results.append(
            RuleResult("CERTIFICATE_UPLOADED", attachments >= 1, "certificate attached" if attachments else "no certificate attached")
        )

    elif profile.key == "offer_letter":
        results.append(validate_pan(values.get("pan")))
        results.append(validate_uan(values.get("uan")))
        results.append(validate_pf(values.get("pf_number")))
        results.append(validate_doj(values.get("doj")))

    return results


def summarize(results: list[RuleResult]) -> dict:
    failed = [r for r in results if not r.ok]
    return {
        "passed": len(results) - len(failed),
        "failed": len(failed),
        "failed_codes": [r.code for r in failed],
        "needs_review": bool(failed),
    }
