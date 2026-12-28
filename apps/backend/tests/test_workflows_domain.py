"""Domain tests for document review, approvals, settings and reports helpers."""

from src.domain.workflows import (
    approval_action,
    approval_plan,
    build_candidates_csv,
    derive_workflow_state,
    doc_label,
    document_action,
    next_approval_level,
    normalize_report_range,
    required_doc_types,
    stored_document_note,
    validate_settings,
)


def test_required_documents_by_experience_level():
    base = required_doc_types(None)
    assert len(base) == 7 and "pan_card" in base and "bgv_form" in base
    experienced = required_doc_types("experienced")
    assert "experience_letter" in experienced and "relieving_letter" in experienced
    assert "payslip" in experienced and len(experienced) == 10
    assert "experience_letter" in required_doc_types("consultant")
    assert "payslip" in required_doc_types("employer_without_pf")
    assert doc_label("pan_card") == "PAN Card"
    assert doc_label("custom_type") == "Custom Type"


def test_document_action_transitions_and_notes():
    assert document_action("MARK_RECEIVED", "STAGED") == ("REVIEW", None, 200)
    assert document_action("verify", "REVIEW") == ("VERIFIED", None, 200)
    assert document_action("VERIFY", "STAGED")[2] == 409
    assert document_action("REQUEST_CLARIFICATION", "REVIEW")[2] == 400
    assert document_action("REQUEST_CLARIFICATION", "REVIEW", "  blurry PAN  ")[0] == "CLARIFY"
    assert document_action("REJECT", "STAGED", "wrong file")[0] == "REJECTED"
    assert document_action("REOPEN", "REJECTED")[0] == "REVIEW"
    assert document_action("REOPEN", "STAGED")[2] == 409
    assert document_action("BOGUS", "REVIEW")[2] == 400
    assert stored_document_note("CLARIFY", " blurry ") == "blurry"
    assert stored_document_note("VERIFIED", "ignored") is None


def test_approval_plan_and_action_rules():
    plan = approval_plan()
    assert [step["level"] for step in plan] == [1, 2, 3]
    assert [step["levelName"] for step in plan] == [
        "Hiring Manager",
        "Business Head",
        "Vice President",
    ]
    assert next_approval_level(1)["levelName"] == "Business Head"
    assert next_approval_level(2)["levelName"] == "Vice President"
    assert next_approval_level(3) is None

    assert approval_action("APPROVE", "PENDING") == ("APPROVED", "APPROVED", None, 200)
    assert approval_action("REJECT", "PENDING", "not eligible")[:3] == (
        "REJECTED",
        "REJECTED",
        None,
    )
    assert approval_action("RETURN", "PENDING")[:3] == (None, None, "A comment is required when returning an approval.")
    assert approval_action("RETURN", "PENDING", "fix documents")[0] == "RETURNED"
    assert approval_action("REOPEN", "RETURNED")[:2] == ("PENDING", None)
    assert approval_action("REOPEN", "APPROVED")[3] == 409
    assert approval_action("APPROVE", "APPROVED")[3] == 409
    assert approval_action("NOPE", "PENDING")[3] == 400


def test_workflow_state_derivation():
    assert derive_workflow_state({"total": 7, "staged": 7, "verified": 0}, {"total": 1, "approved": 0}) == (
        "Draft",
        "Candidate Created",
    )
    assert derive_workflow_state({"total": 7, "staged": 4, "verified": 2}, {"total": 1, "approved": 0}) == (
        "In Progress",
        "Document Review",
    )
    assert derive_workflow_state({"total": 7, "staged": 0, "verified": 7}, {"total": 2, "approved": 1}) == (
        "In Progress",
        "Approval Workflow",
    )
    assert derive_workflow_state({"total": 7, "staged": 0, "verified": 7}, {"total": 2, "approved": 2}) == (
        "Completed",
        "Ready to Join",
    )
    assert derive_workflow_state({"total": 7, "staged": 0, "verified": 7}, {"total": 0, "approved": 0}) == (
        "Completed",
        "Ready to Join",
    )
    assert derive_workflow_state({"total": 0}, {"total": 0, "approved": 0}) == (
        "Draft",
        "Candidate Created",
    )


def test_settings_validation():
    defaults, errors = validate_settings({})
    assert errors == [] and defaults["workspaceName"] == "TechStar Preboarding"
    partial, errors = validate_settings({"workspaceName": "  Acme HR  ", "notifyWeeklyDigest": True})
    assert errors == []
    assert partial["workspaceName"] == "Acme HR" and partial["notifyWeeklyDigest"] is True
    assert partial["hrContactEmail"] == "hr@techstar.ai"

    bad, errors = validate_settings(
        {
            "workspaceName": "A",
            "hrContactEmail": "not-an-email",
            "timezone": "Mars/Olympus",
            "joiningCutoff": "25:99",
            "defaultSlaProfile": "TURBO",
            "notifyEmail": "yes",
        }
    )
    assert bad is None
    joined = " | ".join(errors)
    for expected in ("Workspace name", "valid email", "Timezone", "Joining cutoff", "Default SLA", "notifyEmail"):
        assert expected in joined
    assert validate_settings("not-a-dict")[0] is None


def test_csv_export_helpers():
    assert normalize_report_range("bogus") == "all"
    assert normalize_report_range("30D") == "30d"
    csv_text = build_candidates_csv(
        [
            {
                "id": "TS-TEST",
                "name": "Test, Candidate",
                "email": "test@example.com",
                "mobile": "9876543210",
                "client": "Client A",
                "hiring_type": "Client",
                "position": "QA Analyst",
                "stage": "Ready to Join",
                "status": "Completed",
                "documents_verified": 7,
                "documents_total": 7,
                "approvals_approved": 2,
                "approvals_total": 2,
                "created_at": "2026-12-23",
            }
        ]
    )
    assert "Candidate ID,Candidate Name" in csv_text
    assert '"Test, Candidate"' in csv_text
    assert "TS-TEST" in csv_text and "Ready to Join" in csv_text
