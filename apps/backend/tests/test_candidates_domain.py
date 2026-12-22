"""Domain tests: candidate payload validation and TEMP ID generation."""

from src.domain.candidates import ALPHABET, new_candidate_id, validate_new_candidate

PAYLOAD = {
    "name": "Priya Raghavan",
    "mobile": "9876543210",
    "email": "priya@example.com",
    "client": "Client A",
    "hiringType": "Client",
    "position": "Data Analyst",
}


def test_valid_payload_passes():
    assert validate_new_candidate(PAYLOAD) == []


def test_missing_required_fields():
    errors = validate_new_candidate({})
    joined = " | ".join(errors)
    for field in ("name", "mobile", "email", "client", "hiringType", "position"):
        assert f"Missing field: {field}" in joined


def test_invalid_email_and_mobile():
    errors = validate_new_candidate({**PAYLOAD, "email": "nope", "mobile": "12345"})
    assert "Invalid email address" in errors
    assert "Mobile must be 10 digits" in errors


def test_optional_experience_and_sla_validation():
    ok = validate_new_candidate({**PAYLOAD, "experienceLevel": "Fresher", "slaProfile": "express"})
    assert ok == []
    bad = validate_new_candidate({**PAYLOAD, "experienceLevel": "alien", "slaProfile": "turbo"})
    assert any("experienceLevel" in e for e in bad)
    assert any("slaProfile" in e for e in bad)


def test_candidate_id_format_and_uniqueness():
    ids = {new_candidate_id() for _ in range(50)}
    assert len(ids) == 50
    for cid in ids:
        assert cid.startswith("TS-") and len(cid) == 11
        assert all(ch in ALPHABET for ch in cid[3:])
