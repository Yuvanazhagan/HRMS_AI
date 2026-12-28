"""Validation + normalization for the candidate profile (personalInfo JSONB).

Pure standard library so it can be unit-tested without Postgres.
Drafts may be partial; ``status: "Submitted"`` enforces the full checklist.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any

PROFILE_STATUSES = ("Draft", "Submitted")
GENDERS = ("Male", "Female", "Other", "Prefer not to say")
MARITAL_STATUSES = ("Single", "Married", "Other")
EMPLOYMENT_TYPES = ("Fresher", "Experienced")

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_YEAR_RE = re.compile(r"^\d{4}$")
_PHONE_RE = re.compile(r"^\d{10}$")
_UAN_RE = re.compile(r"^\d{12}$")
_PINCODE_RE = re.compile(r"^\d{6}$")


def _text(value: Any, limit: int = 200) -> str:
    if value is None:
        return ""
    if isinstance(value, (int, float)):
        value = str(value)
    if not isinstance(value, str):
        return ""
    return value.strip()[:limit]


def _dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _valid_date(value: str) -> bool:
    if not _DATE_RE.match(value):
        return False
    try:
        datetime.strptime(value, "%Y-%m-%d")
        return True
    except ValueError:
        return False


def _clean_employment(raw: Any) -> list[dict]:
    items = raw if isinstance(raw, list) else []
    cleaned: list[dict] = []
    for item in items[:10]:
        if not isinstance(item, dict):
            continue
        cleaned.append(
            {
                "company": _text(item.get("company"), 120),
                "designation": _text(item.get("designation"), 120),
                "joiningDate": _text(item.get("joiningDate"), 20),
                "relievingDate": _text(item.get("relievingDate"), 20),
                "experience": _text(item.get("experience"), 20),
                "ctc": _text(item.get("ctc"), 40),
            }
        )
    return cleaned


def validate_profile(payload: Any) -> tuple[dict | None, list[str]]:
    """Return ``(normalized_profile, errors)``; normalized is ``None`` on errors."""
    if not isinstance(payload, dict):
        return None, ["Invalid profile payload"]

    errors: list[str] = []
    status = _text(payload.get("status"), 20) or "Draft"
    if status not in PROFILE_STATUSES:
        errors.append("Profile status must be Draft or Submitted.")
        status = "Draft"
    submitted = status == "Submitted"

    # ------------------------------------------------------------------ personal
    personal_raw = _dict(payload.get("personal"))
    dob = _text(personal_raw.get("dob"), 20)
    gender = _text(personal_raw.get("gender"), 40)
    alternate_mobile = _text(personal_raw.get("alternateMobile"), 20)
    marital_status = _text(personal_raw.get("maritalStatus"), 40)
    nationality = _text(personal_raw.get("nationality"), 60) or "Indian"

    if dob:
        if not _valid_date(dob):
            errors.append("Date of birth must be a valid YYYY-MM-DD date.")
        else:
            try:
                birth = datetime.strptime(dob, "%Y-%m-%d").date()
                if birth > date.today():
                    errors.append("Date of birth cannot be in the future.")
            except ValueError:
                errors.append("Date of birth must be a valid YYYY-MM-DD date.")
    elif submitted:
        errors.append("Date of birth is required.")

    if gender and gender not in GENDERS:
        errors.append("Gender must be one of: " + ", ".join(GENDERS) + ".")
    elif submitted and not gender:
        errors.append("Gender is required.")

    if alternate_mobile and not _PHONE_RE.match(alternate_mobile):
        errors.append("Alternate mobile number must be 10 digits.")

    if marital_status and marital_status not in MARITAL_STATUSES:
        errors.append("Marital status must be one of: " + ", ".join(MARITAL_STATUSES) + ".")
    elif submitted and not marital_status:
        errors.append("Marital status is required.")

    # ------------------------------------------------------------------ education
    education_raw = _dict(payload.get("education"))
    education = {
        "highestQualification": _text(education_raw.get("highestQualification"), 120),
        "specialization": _text(education_raw.get("specialization"), 120),
        "institution": _text(education_raw.get("institution"), 160),
        "yearOfPassing": _text(education_raw.get("yearOfPassing"), 10),
    }
    if education["yearOfPassing"] and not _YEAR_RE.match(education["yearOfPassing"]):
        errors.append("Year of passing must be a 4-digit year.")
    if submitted:
        if not education["highestQualification"]:
            errors.append("Highest qualification is required.")
        if not education["institution"]:
            errors.append("Institution name is required.")
        if not education["yearOfPassing"]:
            errors.append("Year of passing is required.")

    # ------------------------------------------------------------------ employment
    employment_type = _text(payload.get("employmentType"), 30)
    if employment_type and employment_type not in EMPLOYMENT_TYPES:
        errors.append("Employment type must be Fresher or Experienced.")
    if submitted and not employment_type:
        errors.append("Please select Fresher or Experienced.")

    employment = _clean_employment(payload.get("employment"))
    if employment_type == "Fresher":
        employment = []
    elif submitted and employment_type == "Experienced":
        if not employment:
            errors.append("Add at least one previous employment entry.")
        for index, item in enumerate(employment, start=1):
            for key, label in (
                ("company", "company"),
                ("designation", "designation"),
                ("joiningDate", "joining date"),
                ("relievingDate", "last working date"),
            ):
                if not item[key]:
                    errors.append(f"Employment #{index}: {label} is required.")
            for key, label in (("joiningDate", "joining date"), ("relievingDate", "last working date")):
                if item[key] and not _valid_date(item[key]):
                    errors.append(f"Employment #{index}: {label} must be YYYY-MM-DD.")

    # ------------------------------------------------------------------ PF / UAN
    pf_raw = _dict(payload.get("pfDetails"))
    has_pf = _text(payload.get("hasPF"), 20)
    pf_details = {
        "uan": _text(pf_raw.get("uan"), 20),
        "memberId": _text(pf_raw.get("memberId"), 40),
        "previousEmployer": _text(pf_raw.get("previousEmployer"), 120),
    }

    if employment_type == "Fresher":
        has_pf = "Not Applicable"
        pf_details = {"uan": "", "memberId": "", "previousEmployer": ""}
    elif employment_type == "Experienced":
        if has_pf and has_pf not in ("Yes", "No"):
            errors.append("PF account selection must be Yes or No.")
        if submitted and has_pf not in ("Yes", "No"):
            errors.append("Please select whether you have a PF account.")
        if has_pf == "Yes":
            if pf_details["uan"] and not _UAN_RE.match(pf_details["uan"]):
                errors.append("UAN must be 12 digits.")
            if submitted and not pf_details["uan"]:
                errors.append("UAN is required when you have a PF account.")
            if submitted and not pf_details["memberId"]:
                errors.append("PF Member ID is required when you have a PF account.")
        elif has_pf == "No":
            pf_details = {"uan": "", "memberId": "", "previousEmployer": ""}
    elif has_pf not in ("", "Yes", "No"):
        errors.append("PF account selection must be Yes or No.")

    # ------------------------------------------------------------------ address
    address_raw = _dict(payload.get("address"))
    address = {
        "line1": _text(address_raw.get("line1"), 160),
        "line2": _text(address_raw.get("line2"), 160),
        "city": _text(address_raw.get("city"), 80),
        "state": _text(address_raw.get("state"), 80),
        "pincode": _text(address_raw.get("pincode"), 10),
        "country": _text(address_raw.get("country"), 80) or "India",
    }
    if address["pincode"] and not _PINCODE_RE.match(address["pincode"]):
        errors.append("Pincode must be 6 digits.")
    if submitted:
        if not address["line1"]:
            errors.append("Address line 1 is required.")
        if not address["city"]:
            errors.append("City is required.")
        if not address["state"]:
            errors.append("State is required.")
        if not address["pincode"]:
            errors.append("Pincode is required.")
        if not address["country"]:
            errors.append("Country is required.")

    # ------------------------------------------------------------------ BGV consent
    consent_raw = payload.get("bgvConsent", False)
    if not isinstance(consent_raw, bool):
        errors.append("BGV consent must be true or false.")
        bgv_consent = False
    else:
        bgv_consent = consent_raw
    if submitted and not bgv_consent:
        errors.append("Please provide BGV consent before submitting your profile.")

    if errors:
        return None, errors

    normalized = {
        "status": status,
        "personal": {
            "dob": dob,
            "gender": gender,
            "alternateMobile": alternate_mobile,
            "maritalStatus": marital_status,
            "nationality": nationality,
        },
        "education": education,
        "employmentType": employment_type,
        "employment": employment,
        "hasPF": has_pf,
        "pfDetails": pf_details,
        "address": address,
        "bgvConsent": bgv_consent,
    }
    return normalized, []
