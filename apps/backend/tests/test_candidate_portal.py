"""Candidate portal domain + repository tests: profile validation and document submission."""

from __future__ import annotations

import uuid

import pytest

from src.adapters.candidates_repo import PostgresCandidateRepository
from src.adapters.workflows_repo import PostgresWorkflowRepository
from src.config import get_settings
from src.db import connect
from src.domain.profile import validate_profile
from src.domain.workflows import candidate_document_submission


def _fresher_profile() -> dict:
    return {
        "status": "Submitted",
        "personal": {
            "dob": "1998-04-12",
            "gender": "Female",
            "alternateMobile": "9876500011",
            "maritalStatus": "Single",
            "nationality": "Indian",
        },
        "education": {
            "highestQualification": "B.Tech",
            "specialization": "Computer Science",
            "institution": "Anna University",
            "yearOfPassing": "2020",
        },
        "employmentType": "Fresher",
        "employment": [],
        "hasPF": "Not Applicable",
        "pfDetails": {},
        "address": {
            "line1": "12 Anna Salai",
            "line2": "Near Metro",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "pincode": "600002",
            "country": "India",
        },
        "bgvConsent": True,
    }


def _experienced_profile() -> dict:
    profile = _fresher_profile()
    profile["employmentType"] = "Experienced"
    profile["employment"] = [
        {
            "company": "Acme Tech",
            "designation": "Software Engineer",
            "joiningDate": "2020-07-01",
            "relievingDate": "2023-03-31",
            "experience": "2.8",
            "ctc": "850000",
        }
    ]
    profile["hasPF"] = "Yes"
    profile["pfDetails"] = {"uan": "101234567890", "memberId": "MEM12345", "previousEmployer": "Acme Tech"}
    return profile


def test_profile_validation_fresher_and_experienced():
    fresher, errors = validate_profile(_fresher_profile())
    assert errors == [] and fresher is not None
    assert fresher["employment"] == []
    assert fresher["hasPF"] == "Not Applicable" and fresher["bgvConsent"] is True

    experienced, errors = validate_profile(_experienced_profile())
    assert errors == [] and experienced is not None
    assert len(experienced["employment"]) == 1
    assert experienced["pfDetails"]["uan"] == "101234567890"


def test_profile_draft_allows_partial_data():
    draft, errors = validate_profile(
        {"status": "Draft", "personal": {"dob": "1998-04-12"}, "address": {"city": "Chennai"}}
    )
    assert errors == [] and draft is not None
    assert draft["status"] == "Draft" and draft["personal"]["dob"] == "1998-04-12"
    assert draft["address"]["city"] == "Chennai" and draft["address"]["country"] == "India"


def test_profile_validation_errors():
    bad = _fresher_profile()
    bad["personal"]["dob"] = "12-04-1998"
    bad["personal"]["alternateMobile"] = "123"
    bad["education"]["yearOfPassing"] = "20"
    bad["address"]["pincode"] = "600"
    bad["bgvConsent"] = False
    result, errors = validate_profile(bad)
    assert result is None
    joined = " | ".join(errors)
    for expected in (
        "Date of birth",
        "Alternate mobile",
        "Year of passing",
        "Pincode",
        "BGV consent",
    ):
        assert expected in joined

    exp = _experienced_profile()
    exp["pfDetails"]["uan"] = "123"
    exp["employment"][0]["company"] = ""
    result, errors = validate_profile(exp)
    assert result is None
    joined = " | ".join(errors)
    assert "UAN must be 12 digits" in joined and "company is required" in joined

    missing, errors = validate_profile({"status": "Submitted"})
    assert missing is None and len(errors) >= 5

    assert validate_profile("nope")[0] is None


def test_candidate_document_submission_rules():
    # Candidates can upload or re-upload a new version at any active stage.
    assert candidate_document_submission("STAGED")[0] is True
    assert candidate_document_submission("CLARIFY")[0] is True
    assert candidate_document_submission("REJECTED")[0] is True
    assert candidate_document_submission("REVIEW")[0] is True
    assert candidate_document_submission("VALIDATING")[0] is True
    assert candidate_document_submission("VERIFIED")[0] is True
    assert candidate_document_submission("SUPERSEDED")[2] == 409


# --------------------------------------------------------------------------- repo integration


def _repos():
    dsn = get_settings().pg_dsn
    if not dsn:
        pytest.skip("PG_DSN not configured")
    try:
        return PostgresCandidateRepository(dsn), PostgresWorkflowRepository(dsn)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not ready: {exc}")


def test_candidate_workspace_profile_and_document_upload():
    cand_repo, wf_repo = _repos()
    email = f"portal-test-{uuid.uuid4().hex[:6]}@example.com"
    created = cand_repo.create(
        {
            "name": "Portal Test Candidate",
            "mobile": "9876500033",
            "email": email,
            "client": "Client A",
            "hiringType": "Client",
            "position": "Business Analyst",
            "experienceLevel": "fresher",
        }
    )
    cid = created["id"]
    try:
        workspace = wf_repo.get_candidate_workspace(cid)
        assert len(workspace["documents"]) == 7
        assert workspace["documentSummary"]["total"] == 7
        assert workspace["documentSummary"]["awaitingUpload"] == 7
        assert workspace["approvalSummary"]["pending"] == 1

        # Draft profile persists and is returned inside the candidate record.
        draft = _fresher_profile()
        draft["status"] = "Draft"
        draft["bgvConsent"] = False
        profile, errors, status = wf_repo.update_candidate_profile(
            cid, draft, actor="Portal Test Candidate"
        )
        assert status == 200 and errors == [] and profile is not None
        assert cand_repo.get(cid)["personalInfo"]["status"] == "Draft"

        # Submitted profile passes validation and is stored.
        submitted, errors, status = wf_repo.update_candidate_profile(
            cid, _fresher_profile(), actor="Portal Test Candidate"
        )
        assert status == 200 and errors == []
        stored = cand_repo.get(cid)["personalInfo"]
        assert stored["status"] == "Submitted"
        assert stored["education"]["institution"] == "Anna University"
        assert stored["bgvConsent"] is True

        # Validation errors are returned with 400 and do not overwrite stored data.
        bad, errors, status = wf_repo.update_candidate_profile(cid, {"status": "Submitted"})
        assert bad is None and status == 400 and errors

        # Missing candidate -> 404.
        missing, errors, status = wf_repo.update_candidate_profile("TS-NOPE99999", _fresher_profile())
        assert missing is None and status == 404

        # Submit first required document as the candidate.
        doc = workspace["documents"][0]
        result, error = wf_repo.submit_candidate_document(
            doc["id"],
            filename="aadhaar-front.pdf",
            note="Uploaded from candidate portal",
            actor="Portal Test Candidate",
        )
        assert error is None and result is not None
        updated = result["document"]
        assert updated["status"] == "REVIEW"
        assert updated["fileName"] == "aadhaar-front.pdf"
        assert updated["candidateNote"] == "Uploaded from candidate portal"
        assert updated["uploadedAt"]
        assert result["candidate"]["status"] == "In Progress"
        assert result["candidate"]["stage"] == "Document Review"

        # Re-uploading while under review is allowed: creates a new version and sends it back to REVIEW.
        again, error = wf_repo.submit_candidate_document(
            doc["id"], filename="aadhaar-front-v2.pdf", note="Updated copy"
        )
        assert error is None and again is not None
        assert again["document"]["status"] == "REVIEW"
        assert again["document"]["version"] == 2
        assert again["document"]["fileName"] == "aadhaar-front-v2.pdf"
        assert again["document"]["candidateNote"] == "Updated copy"

        # HR verifying the document, then candidate re-uploading a fresh version, bumps version again.
        verified, verify_error = wf_repo.update_document(
            doc["id"], "VERIFY", note=None, actor="Ravi"
        )
        assert verify_error is None and verified is not None
        assert verified["document"]["status"] == "VERIFIED" and verified["document"]["version"] == 2
        v3, v3_error = wf_repo.submit_candidate_document(doc["id"], filename="aadhaar-front-v3.pdf")
        assert v3_error is None and v3 is not None
        assert v3["document"]["status"] == "REVIEW" and v3["document"]["version"] == 3
        assert v3["document"]["fileName"] == "aadhaar-front-v3.pdf"

        # Blank filename -> 400.
        blank, error = wf_repo.submit_candidate_document(workspace["documents"][1]["id"], "  ")
        assert blank is None and error[1] == 400

        workspace_after = wf_repo.get_candidate_workspace(cid)
        uploaded = next(d for d in workspace_after["documents"] if d["id"] == doc["id"])
        assert uploaded["fileName"] == "aadhaar-front-v3.pdf"
        assert uploaded["version"] == 3
        assert workspace_after["documentSummary"]["inReview"] == 1
    finally:
        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute("delete from candidates where id = %s", (cid,))
        conn.close()
