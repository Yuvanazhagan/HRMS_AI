"""Azure Functions v2 HTTP entry points.

GET   /api/health
POST  /api/auth/login
GET   /api/candidates          POST /api/candidates
GET   /api/candidates/{id}
GET   /api/dashboard/stats

GET   /api/documents           PATCH /api/documents/{document_id}
GET   /api/approvals           PATCH /api/approvals/{approval_id}
GET   /api/settings            PUT   /api/settings
GET   /api/reports/summary     GET   /api/reports/export

POST /api/candidates stores the candidate, seeds its document checklist and
approval workflow, and sends the welcome email via SMTP (local Mailpit by
default; set SMTP_* env vars for a real relay).
"""

from __future__ import annotations

import base64
import binascii
import json
import sys
from datetime import datetime, timezone

import azure.functions as func

from src.adapters.registry import (
    get_candidate_repo,
    get_email_sender,
    get_storage,
    get_workflow_repo,
)
from src.config import get_settings
from src.db import ping
from src.domain.candidates import validate_new_candidate
from src.domain.welcome import build_welcome_email
from src.domain.workflows import (
    SETTINGS_DEFAULTS,
    build_candidates_csv,
    normalize_report_range,
)
from src.services.auth import authenticate

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


def _json(payload, status_code: int = 200) -> func.HttpResponse:
    return func.HttpResponse(
        json.dumps(payload, ensure_ascii=False),
        status_code=status_code,
        mimetype="application/json",
        charset="utf-8",
    )


def _json_body(req: func.HttpRequest) -> tuple[dict | None, func.HttpResponse | None]:
    try:
        body = req.get_json()
    except ValueError:
        return None, _json({"error": "Invalid JSON body"}, 400)
    if not isinstance(body, dict):
        return None, _json({"error": "Invalid JSON body"}, 400)
    return body, None


def _workspace_repo_or_error():
    try:
        return get_workflow_repo(), None
    except Exception as exc:  # noqa: BLE001
        return None, _json({"error": f"backend unavailable: {exc}"}, 503)


def _send_welcome_email(candidate: dict) -> dict:
    """Send the welcome email; never fail candidate creation if mail cannot be sent."""
    settings = get_settings()
    subject, body = build_welcome_email(candidate, settings.portal_url)
    try:
        message_id = get_email_sender().send(to=candidate["email"], subject=subject, body=body)
    except Exception as exc:  # noqa: BLE001 - report status in the response
        sys.stderr.write(f"welcome email failed for {candidate.get('id')}: {exc}\n")
        return {"status": "failed", "to": candidate.get("email"), "error": str(exc)[:300]}
    return {"status": "sent", "to": candidate["email"], "messageId": message_id}


@app.route(route="health", methods=["GET"])
def health(req: func.HttpRequest) -> func.HttpResponse:
    s = get_settings()
    db_ok = ping(s.pg_dsn)

    storage_ok = False
    storage_error = None
    try:
        storage_ok = get_storage().check()
    except Exception as exc:  # noqa: BLE001 - report via health payload
        storage_error = str(exc)[:200]

    ok = bool(db_ok and storage_ok)
    payload = {
        "ok": ok,
        "service": s.app_name,
        "version": s.version,
        "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "db": {"provider": "postgres", "ok": bool(db_ok)},
        "storage": {
            "provider": s.storage,
            "ok": bool(storage_ok),
            **({"error": storage_error} if storage_error else {}),
        },
    }
    return _json(payload, 200 if ok else 503)


@app.route(route="auth/login", methods=["POST"])
def auth_login(req: func.HttpRequest) -> func.HttpResponse:
    try:
        body = req.get_json()
    except ValueError:
        return _json({"ok": False, "error": "Invalid JSON body"}, 400)
    if not isinstance(body, dict):
        return _json({"ok": False, "error": "Invalid JSON body"}, 400)

    try:
        repo = get_candidate_repo()
    except Exception as exc:  # noqa: BLE001
        return _json({"ok": False, "error": f"backend unavailable: {exc}"}, 503)

    status, payload = authenticate(
        repo,
        role=str(body.get("role") or "hr"),
        ident=str(body.get("id") or ""),
        password=str(body.get("password") or ""),
    )
    return _json(payload, status)


@app.route(route="candidates", methods=["GET", "POST"])
def candidates_collection(req: func.HttpRequest) -> func.HttpResponse:
    try:
        repo = get_candidate_repo()
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"backend unavailable: {exc}"}, 503)

    if req.method == "GET":
        return _json(repo.list())

    try:
        body = req.get_json()
    except ValueError:
        return _json({"error": "Invalid JSON body"}, 400)
    if not isinstance(body, dict):
        return _json({"error": "Invalid JSON body"}, 400)

    errors = validate_new_candidate(body)
    if errors:
        return _json({"error": "; ".join(errors), "errors": errors}, 400)

    try:
        candidate = repo.create(body)
    except ValueError as exc:
        return _json({"error": str(exc)}, 400)
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not create candidate: {exc}"}, 500)

    welcome = _send_welcome_email(candidate)
    return _json({**candidate, "welcomeEmail": welcome}, 201)


@app.route(route="candidates/{candidate_id}", methods=["GET"])
def candidate_item(req: func.HttpRequest) -> func.HttpResponse:
    try:
        repo = get_candidate_repo()
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"backend unavailable: {exc}"}, 503)

    candidate_id = req.route_params.get("candidate_id", "")
    candidate = repo.get(candidate_id)
    if candidate is None:
        return _json({"error": "Candidate not found"}, 404)
    return _json(candidate)


@app.route(route="dashboard/stats", methods=["GET"])
def dashboard_stats(req: func.HttpRequest) -> func.HttpResponse:
    try:
        repo = get_candidate_repo()
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"backend unavailable: {exc}"}, 503)
    return _json(repo.stats())


# --------------------------------------------------------------------------- Candidate portal


@app.route(route="candidates/{candidate_id}/workspace", methods=["GET"])
def candidate_workspace(req: func.HttpRequest) -> func.HttpResponse:
    candidate_id = (req.route_params.get("candidate_id") or "").strip()
    if not candidate_id:
        return _json({"error": "candidate_id is required"}, 400)
    try:
        candidate_repo = get_candidate_repo()
        workflow_repo = get_workflow_repo()
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"backend unavailable: {exc}"}, 503)

    try:
        candidate = candidate_repo.get(candidate_id)
        if candidate is None:
            return _json({"error": "Candidate not found"}, 404)
        workspace = workflow_repo.get_candidate_workspace(candidate["id"])
        return _json({"candidate": candidate, **workspace})
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not load candidate workspace: {exc}"}, 500)


@app.route(route="candidates/{candidate_id}/profile", methods=["PUT", "PATCH"])
def candidate_profile(req: func.HttpRequest) -> func.HttpResponse:
    candidate_id = (req.route_params.get("candidate_id") or "").strip()
    if not candidate_id:
        return _json({"error": "candidate_id is required"}, 400)
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    body, error_response = _json_body(req)
    if error_response is not None:
        return error_response

    payload = body.get("profile") if isinstance(body.get("profile"), dict) else body
    try:
        result, errors, status_code = repo.update_candidate_profile(
            candidate_id, payload, actor=str(body.get("actor") or candidate_id)
        )
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not save profile: {exc}"}, 500)

    if errors or result is None:
        return _json({"error": "; ".join(errors), "errors": errors}, status_code)

    try:
        candidate = get_candidate_repo().get(candidate_id)
    except Exception:  # noqa: BLE001
        candidate = None
    return _json({"candidate": candidate, "profile": result})


# --------------------------------------------------------------------------- Document Review


@app.route(route="documents", methods=["GET"])
def documents_collection(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response
    try:
        status = req.params.get("status", "ALL")
        search = req.params.get("search", "")
        return _json(repo.list_documents(status=status, search=search))
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not load documents: {exc}"}, 500)


@app.route(route="documents/{document_id}", methods=["PATCH"])
def document_item(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    document_id = (req.route_params.get("document_id") or "").strip()
    if not document_id:
        return _json({"error": "document_id is required"}, 400)

    body, error_response = _json_body(req)
    if error_response is not None:
        return error_response

    try:
        result, error = repo.update_document(
            document_id,
            action=str(body.get("action") or ""),
            note=body.get("note"),
            actor=str(body.get("actor") or "Ravi"),
        )
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not update document: {exc}"}, 500)

    if error:
        return _json({"error": error[0]}, error[1])
    return _json(result)


MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_UPLOAD_EXTENSIONS = (".pdf", ".jpg", ".jpeg", ".png")


def _parse_document_submission(
    req: func.HttpRequest,
) -> tuple[dict | None, func.HttpResponse | None]:
    """Accept multipart/form-data (preferred: real file) or legacy JSON.

    JSON supports either ``{filename, note, actor}`` (metadata only) or
    ``{filename, note, actor, fileBase64, contentType}``.
    """
    content_type = (req.headers.get("Content-Type") or "").lower()
    filename = ""
    note = None
    actor = "Candidate"
    file_bytes: bytes | None = None
    declared_type: str | None = None

    if "multipart/form-data" in content_type:
        form = req.form
        files = req.files
        upload = files.get("file") if files else None
        if upload is not None:
            filename = str(upload.filename or "").strip()
            declared_type = str(upload.content_type or upload.mimetype or "").strip() or None
            try:
                file_bytes = upload.stream.read()
            except Exception as exc:  # noqa: BLE001 - malformed upload
                return None, _json({"error": f"could not read uploaded file: {exc}"}, 400)
        if not filename:
            filename = str(form.get("filename") or "").strip()
        note = form.get("note")
        actor = str(form.get("actor") or "Candidate")
    else:
        body, error_response = _json_body(req)
        if error_response is not None:
            return None, error_response
        filename = str(body.get("filename") or "").strip()
        note = body.get("note")
        actor = str(body.get("actor") or "Candidate")
        declared_type = str(body.get("contentType") or "").strip() or None
        encoded = body.get("fileBase64")
        if encoded is not None:
            if not isinstance(encoded, str):
                return None, _json({"error": "fileBase64 must be a base64 string"}, 400)
            try:
                file_bytes = base64.b64decode(encoded, validate=True)
            except (ValueError, binascii.Error):
                return None, _json({"error": "fileBase64 is not valid base64"}, 400)

    if not filename:
        return None, _json({"error": "filename is required"}, 400)
    if file_bytes is not None:
        if len(file_bytes) == 0:
            return None, _json({"error": "The selected file is empty."}, 400)
        if len(file_bytes) > MAX_UPLOAD_BYTES:
            return None, _json({"error": "File is too large. Maximum size is 10 MB."}, 413)
        lower_name = filename.lower()
        if not lower_name.endswith(ALLOWED_UPLOAD_EXTENSIONS):
            return None, _json({"error": "Only PDF, JPG or PNG files are accepted."}, 400)

    return {
        "filename": filename,
        "note": note,
        "actor": actor,
        "file_bytes": file_bytes,
        "content_type": declared_type,
    }, None


@app.route(route="documents/{document_id}/submit", methods=["POST"])
def document_submit(req: func.HttpRequest) -> func.HttpResponse:
    """Candidate document upload/submission.

    Stores the uploaded file, runs the local validation agent and moves
    STAGED/CLARIFY/REJECTED -> REVIEW with a confidence summary for HR.
    """
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    document_id = (req.route_params.get("document_id") or "").strip()
    if not document_id:
        return _json({"error": "document_id is required"}, 400)

    payload, error_response = _parse_document_submission(req)
    if error_response is not None:
        return error_response

    try:
        result, error = repo.submit_candidate_document(
            document_id,
            filename=payload["filename"],
            note=payload["note"],
            actor=payload["actor"],
            file_bytes=payload["file_bytes"],
            content_type=payload["content_type"],
        )
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not submit document: {exc}"}, 500)

    if error:
        return _json({"error": error[0]}, error[1])

    # AI confidence details are for HR review only — never echo them to the candidate.
    public_result = dict(result or {})
    public_result.pop("validation", None)
    document = public_result.get("document")
    if isinstance(document, dict):
        public_result["document"] = {
            key: value
            for key, value in document.items()
            if key not in ("validation", "agentConfidence")
        }
    return _json(public_result)


@app.route(route="documents/{document_id}/file", methods=["GET"])
def document_file(req: func.HttpRequest) -> func.HttpResponse:
    """Stream the latest uploaded file for a document (HR document preview)."""
    from src.adapters.storage.base import safe_filename

    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    document_id = (req.route_params.get("document_id") or "").strip()
    if not document_id:
        return _json({"error": "document_id is required"}, 400)

    try:
        file_info, error = repo.get_document_file(document_id)
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not load document file: {exc}"}, 500)

    if error:
        return _json({"error": error[0]}, error[1])

    filename = safe_filename(str(file_info.get("filename") or "document"))
    headers = {
        "Content-Disposition": f'inline; filename="{filename}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    }
    return func.HttpResponse(
        file_info["data"],
        status_code=200,
        mimetype=file_info.get("contentType") or "application/octet-stream",
        headers=headers,
    )


# --------------------------------------------------------------------------- Approvals


@app.route(route="approvals", methods=["GET"])
def approvals_collection(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response
    try:
        status = req.params.get("status", "ALL")
        search = req.params.get("search", "")
        return _json(repo.list_approvals(status=status, search=search))
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not load approvals: {exc}"}, 500)


@app.route(route="approvals/{approval_id}", methods=["PATCH"])
def approval_item(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    raw_id = (req.route_params.get("approval_id") or "").strip()
    try:
        approval_id = int(raw_id)
    except ValueError:
        return _json({"error": "approval_id must be an integer"}, 400)

    body, error_response = _json_body(req)
    if error_response is not None:
        return error_response

    try:
        result, error = repo.update_approval(
            approval_id,
            action=str(body.get("action") or ""),
            comment=body.get("comment"),
            actor=str(body.get("actor") or "Ravi"),
        )
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not update approval: {exc}"}, 500)

    if error:
        return _json({"error": error[0]}, error[1])
    return _json(result)


# --------------------------------------------------------------------------- Settings


def _settings_response(repo) -> func.HttpResponse:
    payload = repo.get_settings()
    return _json({**payload, "defaults": SETTINGS_DEFAULTS})


@app.route(route="settings", methods=["GET", "PUT", "PATCH"])
def settings_resource(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response

    if req.method == "GET":
        try:
            return _settings_response(repo)
        except Exception as exc:  # noqa: BLE001
            return _json({"error": f"could not load settings: {exc}"}, 500)

    body, error_response = _json_body(req)
    if error_response is not None:
        return error_response

    try:
        result, errors = repo.update_settings(
            body, actor=str(body.get("actor") or "Ravi")
        )
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not save settings: {exc}"}, 500)

    if errors or result is None:
        return _json({"error": "; ".join(errors), "errors": errors}, 400)
    return _json({**result, "defaults": SETTINGS_DEFAULTS})


# --------------------------------------------------------------------------- Reports


@app.route(route="reports/summary", methods=["GET"])
def reports_summary(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response
    try:
        range_key = normalize_report_range(req.params.get("range"))
        return _json(repo.report_summary(range_key))
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not build report: {exc}"}, 500)


@app.route(route="reports/export", methods=["GET"])
def reports_export(req: func.HttpRequest) -> func.HttpResponse:
    repo, error_response = _workspace_repo_or_error()
    if error_response is not None:
        return error_response
    try:
        range_key = normalize_report_range(req.params.get("range"))
        rows = repo.report_export_rows(range_key)
        csv_text = build_candidates_csv(rows)
    except Exception as exc:  # noqa: BLE001
        return _json({"error": f"could not export report: {exc}"}, 500)

    return func.HttpResponse(
        csv_text,
        status_code=200,
        mimetype="text/csv",
        charset="utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="techstar-preboarding-report-{range_key}.csv"',
            "Cache-Control": "no-store",
        },
    )
