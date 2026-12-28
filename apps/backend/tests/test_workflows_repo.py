"""PostgreSQL integration tests for Document Review, Approvals, Settings and Reports.

Skipped automatically when Postgres is not ready. Every test creates its own
candidate and cleans it up (cascade removes documents + approvals).
"""

from __future__ import annotations

import uuid

import pytest
from psycopg.errors import CheckViolation

from src.adapters.candidates_repo import PostgresCandidateRepository
from src.adapters.workflows_repo import PostgresWorkflowRepository
from src.config import get_settings
from src.db import connect


def _repo_pair():
    dsn = get_settings().pg_dsn
    if not dsn:
        pytest.skip("PG_DSN not configured")
    try:
        return PostgresCandidateRepository(dsn), PostgresWorkflowRepository(dsn)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not ready: {exc}")


def _payload(email: str | None = None) -> dict:
    return {
        "name": "WF Test Candidate",
        "mobile": "9876500002",
        "email": email or f"wf-test-{uuid.uuid4().hex[:6]}@example.com",
        "client": "Client A",
        "hiringType": "Client",
        "position": "Workflow Analyst",
        "experienceLevel": "fresher",
    }


def _delete_candidate(dsn: str, candidate_id: str) -> None:
    with connect(dsn) as conn, conn.cursor() as cur:
        cur.execute("delete from candidates where id = %s", (candidate_id,))
    conn.close()


def test_new_candidate_gets_documents_and_first_approval():
    cand_repo, wf_repo = _repo_pair()
    payload = _payload()
    created = cand_repo.create(payload)
    cid = created["id"]
    try:
        assert created["status"] == "Draft" and created["stage"] == "Candidate Created"
        assert created["documentsTotal"] == 7 and created["documentsVerified"] == 0
        assert created["approvalsTotal"] == 1 and created["approvalsPending"] == 1

        docs = wf_repo.list_documents(search=payload["email"])
        assert len(docs["items"]) == 7
        assert all(d["status"] == "STAGED" for d in docs["items"])
        assert all(d["agentConfidence"] is None for d in docs["items"])

        approvals = wf_repo.list_approvals(search=payload["email"])
        assert len(approvals["items"]) == 1
        step = approvals["items"][0]
        assert step["level"] == 1 and step["levelName"] == "Hiring Manager"
        assert step["status"] == "PENDING" and step["candidateId"] == cid
    finally:
        _delete_candidate(cand_repo.dsn, cid)


def test_document_and_approval_flow_persists_and_completes_candidate():
    cand_repo, wf_repo = _repo_pair()
    payload = _payload()
    created = cand_repo.create(payload)
    cid = created["id"]
    actor = "Test Reviewer"
    try:
        docs = wf_repo.list_documents(search=payload["email"])["items"]
        pan = next(d for d in docs if d["docType"] == "pan_card")

        # Cannot verify a document that has not been received yet.
        result, error = wf_repo.update_document(pan["id"], "VERIFY", actor=actor)
        assert result is None and error[1] == 409

        # Receive + verify each required document.
        for index, doc in enumerate(docs):
            result, error = wf_repo.update_document(doc["id"], "MARK_RECEIVED", actor=actor)
            assert error is None and result["document"]["status"] == "REVIEW"
            if index == 0:
                assert result["candidate"]["status"] == "In Progress"
                assert result["candidate"]["stage"] == "Document Review"

            result, error = wf_repo.update_document(doc["id"], "VERIFY", actor=actor)
            assert error is None and result["document"]["status"] == "VERIFIED"
            assert result["document"]["reviewedBy"] == actor

        candidate = cand_repo.get(cid)
        assert candidate["status"] == "In Progress" and candidate["stage"] == "Approval Workflow"
        assert candidate["documentsVerified"] == 7 and candidate["documentsTotal"] == 7

        # Level 1 approval activates level 2 (Business Head).
        approvals = wf_repo.list_approvals(search=payload["email"])
        assert [step["levelName"] for step in approvals["plan"]] == [
            "Hiring Manager",
            "Business Head",
            "Vice President",
        ]
        assert len(approvals["items"]) == 1
        lvl1 = approvals["items"][0]
        result, error = wf_repo.update_approval(lvl1["id"], "APPROVE", "Looks good", actor=actor)
        assert error is None
        assert result["approval"]["status"] == "APPROVED"
        assert result["nextApproval"]["level"] == 2 and result["nextApproval"]["status"] == "PENDING"
        assert result["nextApproval"]["levelName"] == "Business Head"
        assert result["candidate"]["status"] == "In Progress"

        # Level 2 approval activates level 3 (Vice President).
        result, error = wf_repo.update_approval(
            result["nextApproval"]["id"], "APPROVE", "Business signs off", actor=actor
        )
        assert error is None
        assert result["approval"]["status"] == "APPROVED"
        assert result["nextApproval"]["level"] == 3 and result["nextApproval"]["status"] == "PENDING"
        assert result["nextApproval"]["levelName"] == "Vice President"
        assert result["candidate"]["status"] == "In Progress"

        # Final approval completes the candidate.
        result, error = wf_repo.update_approval(
            result["nextApproval"]["id"], "APPROVE", "VP cleared", actor=actor
        )
        assert error is None
        assert result["nextApproval"] is None
        assert result["candidate"]["status"] == "Completed"
        assert result["candidate"]["stage"] == "Ready to Join"

        candidate = cand_repo.get(cid)
        assert candidate["status"] == "Completed"
        assert candidate["approvalsApproved"] == 3 and candidate["approvalsTotal"] == 3

        # Approved steps cannot be decided again or reopened here.
        again, error = wf_repo.update_approval(lvl1["id"], "APPROVE", actor=actor)
        assert again is None and error[1] == 409

        # Requesting clarification requires a note and moves the candidate back to In Progress.
        pan_now = next(d for d in wf_repo.list_documents(search=payload["email"])["items"] if d["id"] == pan["id"])
        reopened, error = wf_repo.update_document(pan_now["id"], "REOPEN", actor=actor)
        assert error is None and reopened["document"]["status"] == "REVIEW"
        no_note, error = wf_repo.update_document(pan_now["id"], "REQUEST_CLARIFICATION", actor=actor)
        assert no_note is None and error[1] == 400
        clarified, error = wf_repo.update_document(
            pan_now["id"], "REQUEST_CLARIFICATION", "PAN number is unreadable", actor=actor
        )
        assert error is None and clarified["document"]["status"] == "CLARIFY"
        assert clarified["document"]["reviewNote"] == "PAN number is unreadable"
        assert clarified["candidate"]["status"] == "In Progress"
        assert clarified["candidate"]["stage"] == "Document Review"

        # Verify it again -> candidate returns to Ready to Join.
        wf_repo.update_document(pan_now["id"], "REOPEN", actor=actor)
        final, error = wf_repo.update_document(pan_now["id"], "VERIFY", actor=actor)
        assert error is None and final["document"]["status"] == "VERIFIED"
        assert final["candidate"]["status"] == "Completed"
    finally:
        _delete_candidate(cand_repo.dsn, cid)


def test_document_agent_confidence_roundtrip():
    cand_repo, wf_repo = _repo_pair()
    payload = _payload()
    created = cand_repo.create(payload)
    cid = created["id"]
    try:
        docs = wf_repo.list_documents(search=payload["email"])["items"]
        pan = next(d for d in docs if d["docType"] == "pan_card")
        assert pan["agentConfidence"] is None

        with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "update documents set agent_confidence = %s where id = %s",
                (0.92, pan["id"]),
            )

        reread = next(
            d
            for d in wf_repo.list_documents(search=payload["email"])["items"]
            if d["id"] == pan["id"]
        )
        assert reread["agentConfidence"] == pytest.approx(0.92, abs=1e-4)

        with pytest.raises(CheckViolation):
            with connect(cand_repo.dsn) as conn, conn.cursor() as cur:
                cur.execute(
                    "update documents set agent_confidence = %s where id = %s",
                    (1.5, pan["id"]),
                )
    finally:
        _delete_candidate(cand_repo.dsn, cid)


def test_approval_reject_return_and_reopen():
    cand_repo, wf_repo = _repo_pair()
    payload = _payload()
    created = cand_repo.create(payload)
    cid = created["id"]
    try:
        approval = wf_repo.list_approvals(search=payload["email"])["items"][0]
        assert wf_repo.update_approval(approval["id"], "RETURN")[1][1] == 400
        returned, error = wf_repo.update_approval(approval["id"], "RETURN", "Please correct the fitment")
        assert error is None and returned["approval"]["status"] == "RETURNED"
        reopened, error = wf_repo.update_approval(approval["id"], "REOPEN")
        assert error is None and reopened["approval"]["status"] == "PENDING"
        assert reopened["approval"]["comment"] is None and reopened["approval"]["decidedBy"] is None
        rejected, error = wf_repo.update_approval(approval["id"], "REJECT", "Role closed")
        assert error is None and rejected["approval"]["status"] == "REJECTED"
        reopened, error = wf_repo.update_approval(approval["id"], "REOPEN")
        assert error is None and reopened["approval"]["status"] == "PENDING"
    finally:
        _delete_candidate(cand_repo.dsn, cid)


def test_settings_update_persists_and_validates():
    _, wf_repo = _repo_pair()
    original = wf_repo.get_settings()["settings"]
    try:
        updated, errors = wf_repo.update_settings(
            {
                "workspaceName": "TechStar Test Workspace",
                "notifyWeeklyDigest": True,
                "defaultSlaProfile": "FAST_TRACK",
            },
            actor="Settings Tester",
        )
        assert errors == [] and updated is not None
        assert updated["settings"]["workspaceName"] == "TechStar Test Workspace"
        assert updated["settings"]["notifyWeeklyDigest"] is True
        assert updated["settings"]["defaultSlaProfile"] == "FAST_TRACK"
        assert updated["updatedBy"] == "Settings Tester"

        reread = wf_repo.get_settings()["settings"]
        assert reread["workspaceName"] == "TechStar Test Workspace"
        assert reread["notifyWeeklyDigest"] is True
        assert reread["hrContactEmail"] == original["hrContactEmail"]

        bad, errors = wf_repo.update_settings({"hrContactEmail": "nope", "joiningCutoff": "9pm"})
        assert bad is None
        assert any("valid email" in e for e in errors)
        assert any("HH:MM" in e for e in errors)
    finally:
        restored, errors = wf_repo.update_settings(original, actor="Ravi Menon")
        assert errors == [] and restored is not None


def test_report_summary_and_export_reflect_candidates():
    cand_repo, wf_repo = _repo_pair()
    payload = _payload()
    created = cand_repo.create(payload)
    cid = created["id"]
    try:
        summary = wf_repo.report_summary("all")
        totals = summary["totals"]
        assert totals["candidates"] >= 1 and totals["documentsTotal"] >= 7
        assert summary["range"] == "all" and summary["generatedAt"]
        assert len(summary["documentsByType"]) >= 7
        assert any(item["label"] == "PAN Card" for item in summary["documentsByType"])
        assert any(item["client"] == "Client A" for item in summary["byClient"])
        assert any(item["hiringType"] == "Client" for item in summary["byHiringType"])
        assert any(item["stage"] == "Candidate Created" for item in summary["byStage"])
        assert isinstance(summary["byMonth"], list)

        rows = wf_repo.report_export_rows("all")
        exported = next((row for row in rows if row["id"] == cid), None)
        assert exported is not None
        assert exported["documents_total"] == 7 and exported["documents_verified"] == 0
        assert exported["approvals_total"] == 1

        month_summary = wf_repo.report_summary("month")
        assert month_summary["range"] == "month" and month_summary["totals"]["candidates"] >= 1
        thirty = wf_repo.report_summary("30d")
        assert thirty["range"] == "30d"
    finally:
        _delete_candidate(cand_repo.dsn, cid)
