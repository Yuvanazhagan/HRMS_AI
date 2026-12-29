"""Tests for the local (Foundry-style) document validation agent and its integration."""

from __future__ import annotations

import base64
import hashlib
import json
import struct
import uuid
import zlib
from pathlib import Path

import pytest

from src.adapters.candidates_repo import PostgresCandidateRepository
from src.adapters.storage.local_fs import LocalFileStore
from src.adapters.workflows_repo import PostgresWorkflowRepository
from src.agents.document_validation import (
    AGENT_SPEC,
    LocalDocumentValidationAgent,
    ValidationInput,
)
from src.agents.document_validation import scoring
from src.config import get_settings
from src.db import connect
from src.functions.app import _parse_document_submission


# --------------------------------------------------------------------------- fixtures/helpers


def _pdf_bytes(text: str, pad_to: int = 900) -> bytes:
    stream = f"BT /F1 12 Tf ({text}) Tj ET".encode("latin-1", errors="ignore")
    body = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n"
        b"4 0 obj << /Length " + str(len(stream)).encode() + b" >> stream\n"
        + stream
        + b"\nendstream endobj\n"
    )
    if len(body) < pad_to:
        body += b"% " + b"x" * max(0, pad_to - len(body) - 3) + b"\n"
    return body


def _png_bytes(width: int, height: int, pattern: bool = True) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    rows: list[bytes] = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            if pattern:
                v = 255 if ((x // 8 + y // 8) % 2 == 0) else 0
            else:
                v = 32
            row.extend([v, v, v])
        rows.append(bytes(row))
    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def _run(doc_type: str, filename: str, data: bytes | None, **extra) -> dict:
    agent = LocalDocumentValidationAgent()
    payload = ValidationInput(
        doc_type=doc_type,
        doc_label=doc_type.replace("_", " ").title(),
        filename=filename,
        file_bytes=data,
        content_type=extra.pop("content_type", "application/pdf" if (filename or "").lower().endswith(".pdf") else "image/png"),
        candidate_name=extra.pop("candidate_name", "Priya Raghavan"),
        **extra,
    )
    return agent.run(payload)


def _check(result: dict, check_id: str) -> dict:
    return next(c for c in result["checks"] if c["id"] == check_id)


# --------------------------------------------------------------------------- unit: agent setup


def test_agent_spec_is_foundry_style():
    assert AGENT_SPEC["name"] == "techstar-doc-validation"
    assert AGENT_SPEC["version"]
    assert "HR/TA decides" in AGENT_SPEC["instructions"]
    tool_names = {t["name"] for t in AGENT_SPEC["tools"]}
    assert {"inspect_file", "evaluate_document_type", "match_candidate", "check_duplicate", "score_confidence"} <= tool_names
    assert "score" in AGENT_SPEC["responseSchema"]["required"]
    agent = LocalDocumentValidationAgent()
    assert agent.spec is AGENT_SPEC


def test_agent_high_confidence_pan_pdf():
    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    result = _run("pan_card", "priya-raghavan-pan.pdf", pdf)
    assert result["agent"]["mode"] == "local-rules"
    assert result["score"] == 100
    assert result["band"] == "HIGH" and result["bandLabel"] == "High"
    assert result["verdict"] == "LIKELY_VALID"
    assert result["suggestedAction"] == "VERIFY"
    assert len(result["checks"]) == 6
    assert all(c["status"] == "pass" for c in result["checks"])
    assert _check(result, "document_type_match")["message"].find("ABCDE1234F") >= 0
    assert result["file"]["kind"] == "pdf" and result["file"]["pages"] == 1
    assert result["reasons"] == []


def test_agent_pan_pdf_without_pan_number_is_flagged_for_hr_review():
    pdf = _pdf_bytes("Priya Raghavan bank statement savings account summary")
    result = _run("pan_card", "priya-pan.pdf", pdf)
    assert _check(result, "document_type_match")["status"] == "fail"
    assert "PAN number format" in _check(result, "document_type_match")["message"]
    assert result["score"] == 75
    assert result["band"] == "MEDIUM"
    assert result["verdict"] == "HR_REVIEW"
    assert result["suggestedAction"] == "MANUAL_REVIEW"
    assert any("PAN number format" in reason for reason in result["reasons"])


def test_agent_passport_photo_good_and_low_resolution():
    good = _run("passport_photo", "priya-passport-photo.png", _png_bytes(400, 500), content_type="image/png")
    assert _check(good, "document_type_match")["status"] == "pass"
    assert _check(good, "readability")["status"] == "pass"
    assert good["band"] == "HIGH" and good["verdict"] == "LIKELY_VALID"
    assert good["file"]["width"] == 400 and good["file"]["height"] == 500

    low = _run("passport_photo", "priya-passport-photo.png", _png_bytes(120, 150), content_type="image/png")
    assert _check(low, "readability")["status"] == "fail"
    assert _check(low, "document_type_match")["status"] == "fail"
    assert low["band"] == "LOW"
    assert low["verdict"] == "LIKELY_CLARIFY"
    assert low["suggestedAction"] == "REQUEST_CLARIFICATION"

    pdf = _run("passport_photo", "priya-photo.pdf", _pdf_bytes("Priya Raghavan passport photo"))
    assert _check(pdf, "file_format")["status"] == "fail"
    assert _check(pdf, "document_type_match")["status"] == "fail"
    assert pdf["band"] == "LOW"


def test_agent_image_without_text_renormalises_skipped_checks():
    result = _run("aadhaar", "aadhaar.png", _png_bytes(600, 400), content_type="image/png", candidate_name="Priya Raghavan")
    assert _check(result, "document_type_match")["status"] == "warn"
    assert _check(result, "candidate_match")["status"] == "skipped"
    assert _check(result, "file_present")["status"] == "pass"
    assert _check(result, "readability")["status"] == "pass"
    # 15 + 15 + 15 + 12.5 + 10 = 67.5 of 80 applicable weight -> 84 (MEDIUM).
    assert result["score"] == 84
    assert result["band"] == "MEDIUM"


def test_agent_aadhaar_text_and_mismatched_name_sets_zero():
    pdf = _pdf_bytes("Some Other Person Aadhaar 1234 5678 9012 address proof")
    result = _run("aadhaar", "scan.pdf", pdf, candidate_name="Priya Raghavan")
    assert _check(result, "document_type_match")["status"] == "pass"
    assert _check(result, "candidate_match")["status"] == "fail"
    assert "mismatch" in _check(result, "candidate_match")["message"].lower()
    # Even though other checks pass, a candidate name mismatch drops confidence to 0.
    assert result["score"] == 0
    assert result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"
    assert "critical pre-check failed" in result["summary"]


def test_agent_pan_pdf_of_other_person_sets_zero():
    pdf = _pdf_bytes("Arun Kumar PAN Card ABCDE1234F")
    result = _run("pan_card", "arun-pan.pdf", pdf, candidate_name="Priya Raghavan")
    assert _check(result, "document_type_match")["status"] == "pass"
    assert _check(result, "candidate_match")["status"] == "fail"
    assert "Candidate name mismatch" in _check(result, "candidate_match")["message"]
    # Raw weighted score would be 80 (MEDIUM) but identity mismatch forces 0 / Low.
    assert result["score"] == 0
    assert result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"
    assert any("Candidate name mismatch" in r for r in result["reasons"])


def test_agent_duplicate_hash_is_flagged_and_sets_zero():
    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    digest = hashlib.sha256(pdf).hexdigest()
    result = _run("aadhaar", "priya-aadhaar.pdf", pdf, duplicate_labels={digest: "PAN Card"})
    assert _check(result, "duplicate_check")["status"] == "fail"
    assert "Duplicate file" in _check(result, "duplicate_check")["message"]
    assert "PAN Card" in _check(result, "duplicate_check")["message"]
    assert any("Duplicate file" in r for r in result["reasons"])
    assert result["score"] == 0
    assert result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"


def test_agent_duplicate_forces_zero_on_otherwise_valid_file():
    pdf = _pdf_bytes("Priya Raghavan Aadhaar 1234 5678 9012")
    digest = hashlib.sha256(pdf).hexdigest()
    result = _run("aadhaar", "priya-aadhaar.pdf", pdf, duplicate_labels={digest: "Resume / CV"})
    # Raw weighted score would be 90 (HIGH) but a duplicate proves re-use -> 0 / Low.
    assert result["score"] == 0
    assert result["band"] == "LOW" and result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"
    assert "Duplicate file" in result["summary"] and "0%" in result["summary"]


def test_agent_missing_file_is_low_confidence_but_not_an_error():
    result = _run("education", "degree.pdf", None)
    assert _check(result, "file_present")["status"] == "fail"
    assert _check(result, "file_format")["status"] == "fail"
    assert _check(result, "readability")["status"] == "fail"
    assert result["score"] == 0
    assert result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"


def test_agent_invalid_format_and_extension_mismatch():
    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    result = _run("pan_card", "priya-pan.png", pdf, content_type="image/png")
    assert _check(result, "file_format")["status"] == "fail"
    assert "does not match" in _check(result, "file_format")["message"]
    # A file-format failure is capped to LOW so HR is prompted to request a re-upload.
    assert result["score"] == 59
    assert result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"

    exe = _run("resume", "resume.exe", b"MZ" + b"\x00" * 800, content_type="application/octet-stream")
    assert _check(exe, "file_format")["status"] == "fail"
    assert "Unsupported file type" in _check(exe, "file_format")["message"]


def test_scoring_bands_and_weights():
    assert scoring.band_for_score(100) == "HIGH"
    assert scoring.band_for_score(85) == "HIGH"
    assert scoring.band_for_score(84) == "MEDIUM"
    assert scoring.band_for_score(60) == "MEDIUM"
    assert scoring.band_for_score(59) == "LOW"
    assert scoring.band_for_score(0) == "LOW"

    checks = [
        scoring.make_check("a", "A", "pass", "ok", weight=50),
        scoring.make_check("b", "B", "skipped", "skip", weight=50),
    ]
    outcome = scoring.score_checks(checks)
    assert outcome["score"] == 100 and outcome["band"] == "HIGH"
    assert outcome["verdict"] == "LIKELY_VALID" and outcome["suggestedAction"] == "VERIFY"

    checks = [
        scoring.make_check("a", "A", "pass", "ok", weight=40),
        scoring.make_check("b", "B", "warn", "check", weight=40),
        scoring.make_check("c", "C", "fail", "bad", weight=20),
    ]
    outcome = scoring.score_checks(checks)
    assert outcome["score"] == 60 and outcome["band"] == "MEDIUM"
    assert outcome["reasons"] == ["check", "bad"]


# --------------------------------------------------------------------------- request parsing


def _multipart_request(fields: dict[str, str], file_field: tuple[str, str, bytes] | None = None):
    import azure.functions as func

    boundary = "----techstarTestBoundary"
    parts: list[bytes] = []
    for key, value in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode()
        )
    if file_field is not None:
        filename, content_type, data = file_field
        parts.append(
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n"
            ).encode()
            + data
            + b"\r\n"
        )
    parts.append(f"--{boundary}--\r\n".encode())
    return func.HttpRequest(
        method="POST",
        url="http://localhost/api/documents/doc1/submit",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        route_params={"document_id": "doc1"},
        body=b"".join(parts),
    )


def test_parse_multipart_submission():
    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    req = _multipart_request(
        {"note": "Uploaded from portal", "actor": "Priya Raghavan"},
        ("priya-pan.pdf", "application/pdf", pdf),
    )
    payload, error = _parse_document_submission(req)
    assert error is None and payload is not None
    assert payload["filename"] == "priya-pan.pdf"
    assert payload["note"] == "Uploaded from portal"
    assert payload["actor"] == "Priya Raghavan"
    assert payload["content_type"] == "application/pdf"
    assert payload["file_bytes"] == pdf


def test_parse_json_submission_variants_and_errors():
    import azure.functions as func

    def json_req(body: dict):
        return func.HttpRequest(
            method="POST",
            url="http://localhost/api/documents/doc1/submit",
            headers={"Content-Type": "application/json"},
            route_params={"document_id": "doc1"},
            body=json.dumps(body).encode(),
        )

    legacy, err = _parse_document_submission(json_req({"filename": "legacy.pdf", "note": "n"}))
    assert err is None and legacy["file_bytes"] is None and legacy["filename"] == "legacy.pdf"

    raw = _pdf_bytes("Priya Raghavan PAN ABCDE1234F")
    encoded, err = _parse_document_submission(
        json_req({"filename": "pan.pdf", "fileBase64": base64.b64encode(raw).decode(), "contentType": "application/pdf"})
    )
    assert err is None and encoded["file_bytes"] == raw and encoded["content_type"] == "application/pdf"

    _, err = _parse_document_submission(json_req({"filename": "  "}))
    assert err is not None and err.status_code == 400
    _, err = _parse_document_submission(json_req({"filename": "bad.pdf", "fileBase64": "!!!notbase64"}))
    assert err is not None and err.status_code == 400
    _, err = _parse_document_submission(
        json_req({"filename": "tool.exe", "fileBase64": base64.b64encode(b"MZ" + b"\0" * 20).decode()})
    )
    assert err is not None and err.status_code == 400
    _, err = _parse_document_submission(
        json_req({"filename": "huge.pdf", "fileBase64": base64.b64encode(b"x" * (10 * 1024 * 1024 + 1)).decode()})
    )
    assert err is not None and err.status_code == 413
    empty_req = _multipart_request({"note": "n"}, ("empty.pdf", "application/pdf", b""))
    _, err = _parse_document_submission(empty_req)
    assert err is not None and err.status_code == 400


def test_candidate_submit_route_forwards_file_and_strips_validation(monkeypatch):
    from src.functions import app as app_module

    captured: dict = {}

    class FakeRepo:
        def submit_candidate_document(self, document_id, **kwargs):
            captured.update({"document_id": document_id, **kwargs})
            return {
                "document": {
                    "id": document_id,
                    "status": "REVIEW",
                    "fileName": "priya-pan.pdf",
                    "agentConfidence": 0.96,
                    "validation": {"score": 96, "band": "HIGH"},
                },
                "candidate": {"id": "C1", "status": "In Progress"},
                "validation": {"score": 96, "band": "HIGH", "checks": []},
            }, None

    import azure.functions as func

    monkeypatch.setattr(app_module, "get_workflow_repo", lambda: FakeRepo())
    raw = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    base_req = _multipart_request(
        {"note": "from portal", "actor": "Priya Raghavan"},
        ("priya-pan.pdf", "application/pdf", raw),
    )
    req = func.HttpRequest(
        method="POST",
        url="http://localhost/api/documents/doc-123/submit",
        headers={"Content-Type": base_req.headers.get("Content-Type")},
        route_params={"document_id": "doc-123"},
        body=base_req.get_body(),
    )
    response = app_module.document_submit(req)
    assert response.status_code == 200
    payload = json.loads(response.get_body())
    assert captured["document_id"] == "doc-123"
    assert captured["file_bytes"] == raw and captured["content_type"] == "application/pdf"
    assert captured["note"] == "from portal" and captured["actor"] == "Priya Raghavan"
    assert "validation" not in payload and "validation" not in payload["document"]
    assert "agentConfidence" not in payload["document"]
    assert payload["document"]["status"] == "REVIEW"


def test_document_file_route_streams_preview_with_safe_headers(monkeypatch):
    import azure.functions as func

    from src.functions import app as app_module

    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")

    class FakeRepo:
        def get_document_file(self, document_id):
            assert document_id == "doc-123"
            return {
                "documentId": document_id,
                "filename": "priya pan.pdf",
                "contentType": "application/pdf",
                "sizeBytes": len(pdf),
                "data": pdf,
            }, None

    monkeypatch.setattr(app_module, "get_workflow_repo", lambda: FakeRepo())
    req = func.HttpRequest(
        method="GET",
        url="http://localhost/api/documents/doc-123/file",
        headers={},
        route_params={"document_id": "doc-123"},
        body=b"",
    )
    response = app_module.document_file(req)
    assert response.status_code == 200
    assert response.mimetype == "application/pdf"
    assert response.get_body() == pdf
    headers = {k.lower(): v for k, v in response.headers.items()}
    assert headers.get("content-disposition") == 'inline; filename="priya_pan.pdf"'
    assert headers.get("x-content-type-options") == "nosniff"
    assert headers.get("cache-control") == "no-store"


def test_document_file_route_returns_404_when_missing(monkeypatch):
    import azure.functions as func

    from src.functions import app as app_module

    class FakeRepo:
        def get_document_file(self, document_id):
            return None, ("No uploaded file is available for this document.", 404)

    monkeypatch.setattr(app_module, "get_workflow_repo", lambda: FakeRepo())
    req = func.HttpRequest(
        method="GET",
        url="http://localhost/api/documents/doc-404/file",
        headers={},
        route_params={"document_id": "doc-404"},
        body=b"",
    )
    response = app_module.document_file(req)
    assert response.status_code == 404
    assert "No uploaded file" in json.loads(response.get_body())["error"]


# --------------------------------------------------------------------------- repository integration


def _repo_pair():
    dsn = get_settings().pg_dsn
    if not dsn:
        pytest.skip("PG_DSN not configured")
    try:
        return PostgresCandidateRepository(dsn), PostgresWorkflowRepository(dsn)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not ready: {exc}")


def test_submission_runs_agent_and_shares_score_with_hr_only(tmp_path: Path):
    cand_repo, wf_repo = _repo_pair()
    store = LocalFileStore(tmp_path)
    email = f"agent-test-{uuid.uuid4().hex[:6]}@example.com"
    created = cand_repo.create(
        {
            "name": "Agent Test Candidate",
            "mobile": "9876500044",
            "email": email,
            "client": "Client A",
            "hiringType": "Client",
            "position": "Data Analyst",
            "experienceLevel": "fresher",
        }
    )
    cid = created["id"]
    try:
        docs = wf_repo.get_candidate_workspace(cid)["documents"]
        pan = next(d for d in docs if d["docType"] == "pan_card")
        edu = next(d for d in docs if d["docType"] == "education")
        aadhaar = next(d for d in docs if d["docType"] == "aadhaar")

        pdf = _pdf_bytes("Agent Test Candidate PAN Card ABCDE1234F")
        result, error = wf_repo.submit_candidate_document(
            pan["id"],
            filename="agent-pan.pdf",
            note="Uploaded from portal",
            actor="Agent Test Candidate",
            file_bytes=pdf,
            content_type="application/pdf",
            storage=store,
        )
        assert error is None and result is not None
        doc = result["document"]
        validation = result["validation"]
        assert doc["status"] == "REVIEW"
        assert doc["fileName"] == "agent-pan.pdf"
        assert doc["candidateNote"] == "Uploaded from portal"
        assert doc["validation"]["runId"] == validation["runId"]
        assert validation["band"] == "HIGH" and validation["score"] == 100
        assert validation["verdict"] == "LIKELY_VALID"
        assert len(validation["checks"]) == 6
        assert validation["agent"]["mode"] == "local-rules"

        # HR preview endpoint data comes from the latest stored file.
        file_info, file_error = wf_repo.get_document_file(pan["id"], storage=store)
        assert file_error is None and file_info is not None
        assert file_info["filename"] == "agent-pan.pdf"
        assert file_info["contentType"] == "application/pdf"
        assert file_info["data"] == pdf and file_info["sizeBytes"] == len(pdf)
        missing_file, missing_error = wf_repo.get_document_file("no-such-doc", storage=store)
        assert missing_file is None and missing_error is not None and missing_error[1] == 404

        # File bytes + run persisted.
        digest = hashlib.sha256(pdf).hexdigest()
        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "select filename, content_type, size_bytes, sha256, blob_key from document_files where document_id = %s",
                (pan["id"],),
            )
            file_row = cur.fetchone()
            assert file_row["filename"] == "agent-pan.pdf"
            assert int(file_row["size_bytes"]) == len(pdf)
            assert file_row["sha256"] == digest
            assert store.get(file_row["blob_key"]) == pdf
            cur.execute(
                "select agent_name, score, band, verdict, checks, details from document_validation_runs where document_id = %s order by id desc",
                (pan["id"],),
            )
            run_row = cur.fetchone()
            assert run_row["agent_name"] == "techstar-doc-validation"
            assert int(run_row["score"]) == 100 and run_row["band"] == "HIGH"
            assert len(run_row["checks"]) == 6
        conn.close()

        # HR document list exposes the validation summary for review.
        hr_docs = wf_repo.list_documents(search=email)["items"]
        hr_pan = next(d for d in hr_docs if d["id"] == pan["id"])
        assert hr_pan["validation"]["score"] == 100
        assert hr_pan["validation"]["band"] == "HIGH"
        assert hr_pan["validation"]["checks"][0]["label"]

        # Candidate workspace must not leak the HR-only AI score.
        candidate_docs = wf_repo.get_candidate_workspace(cid)["documents"]
        candidate_pan = next(d for d in candidate_docs if d["id"] == pan["id"])
        assert "validation" not in candidate_pan
        assert candidate_pan["status"] == "REVIEW"

        # Duplicate content uploaded against another checklist item is flagged.
        dup_result, dup_error = wf_repo.submit_candidate_document(
            aadhaar["id"],
            filename="agent-aadhaar.pdf",
            file_bytes=pdf,
            content_type="application/pdf",
            storage=store,
        )
        assert dup_error is None and dup_result is not None
        dup_checks = {c["id"]: c for c in dup_result["validation"]["checks"]}
        assert dup_checks["duplicate_check"]["status"] == "fail"
        assert "PAN Card" in dup_checks["duplicate_check"]["message"]
        assert dup_result["validation"]["score"] == 0
        assert dup_result["validation"]["band"] == "LOW"
        assert dup_result["validation"]["verdict"] == "LIKELY_CLARIFY"

        # Metadata-only (legacy) submission still moves to REVIEW with a low-confidence flag.
        legacy_result, legacy_error = wf_repo.submit_candidate_document(
            edu["id"], filename="degree.pdf", note="Legacy upload"
        )
        assert legacy_error is None and legacy_result is not None
        legacy_val = legacy_result["validation"]
        assert legacy_result["document"]["status"] == "REVIEW"
        assert legacy_val["band"] == "LOW"
        legacy_checks = {c["id"]: c for c in legacy_val["checks"]}
        assert legacy_checks["file_present"]["status"] == "fail"
        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute("select count(*) as c from document_files where document_id = %s", (edu["id"],))
            assert int(cur.fetchone()["c"]) == 0
        conn.close()
        no_file, no_file_error = wf_repo.get_document_file(edu["id"], storage=store)
        assert no_file is None and no_file_error is not None and no_file_error[1] == 404

        # Re-uploading while under review is allowed: new version, re-validated, preview uses latest file.
        pdf_v2 = _pdf_bytes("Agent Test Candidate PAN Card ZZZZZ9999Z")
        again, error = wf_repo.submit_candidate_document(
            pan["id"],
            filename="agent-pan-v2.pdf",
            note="Corrected PAN copy",
            file_bytes=pdf_v2,
            content_type="application/pdf",
            storage=store,
        )
        assert error is None and again is not None
        assert again["document"]["status"] == "REVIEW"
        assert again["document"]["version"] == 2
        assert again["document"]["fileName"] == "agent-pan-v2.pdf"
        assert again["validation"]["score"] == 100 and again["validation"]["band"] == "HIGH"
        latest_file, latest_error = wf_repo.get_document_file(pan["id"], storage=store)
        assert latest_error is None and latest_file is not None
        assert latest_file["filename"] == "agent-pan-v2.pdf" and latest_file["data"] == pdf_v2
        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute("select count(*) as c from document_files where document_id = %s", (pan["id"],))
            assert int(cur.fetchone()["c"]) == 2  # old + new upload history kept
            cur.execute("select count(*) as c from document_validation_runs where document_id = %s", (pan["id"],))
            assert int(cur.fetchone()["c"]) == 2
        conn.close()

        # HR verifies v2; candidate re-uploads again from VERIFIED -> v3 back to REVIEW.
        verified, verify_error = wf_repo.update_document(
            pan["id"], "VERIFY", note=None, actor="Ravi"
        )
        assert verify_error is None and verified is not None
        assert verified["document"]["status"] == "VERIFIED" and verified["document"]["version"] == 2
        pdf_v3 = _pdf_bytes("Agent Test Candidate PAN Card YYYYY8888Y")
        reuploaded, reupload_error = wf_repo.submit_candidate_document(
            pan["id"],
            filename="agent-pan-v3.pdf",
            note="Latest PAN copy",
            file_bytes=pdf_v3,
            content_type="application/pdf",
            storage=store,
        )
        assert reupload_error is None and reuploaded is not None
        assert reuploaded["document"]["status"] == "REVIEW"
        assert reuploaded["document"]["version"] == 3
        assert reuploaded["document"]["fileName"] == "agent-pan-v3.pdf"
        assert reuploaded["candidate"]["stage"] == "Document Review"
        latest_file_v3, latest_error_v3 = wf_repo.get_document_file(pan["id"], storage=store)
        assert latest_error_v3 is None and latest_file_v3 is not None
        assert latest_file_v3["filename"] == "agent-pan-v3.pdf" and latest_file_v3["data"] == pdf_v3
    finally:
        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute("delete from candidates where id = %s", (cid,))
        conn.close()
