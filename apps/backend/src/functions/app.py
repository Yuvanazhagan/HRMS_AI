"""Azure Functions v2 HTTP entry points (Day 1 API skeleton).

GET  /api/health
POST /api/auth/login
GET  /api/candidates          POST /api/candidates
GET  /api/candidates/{id}
GET  /api/dashboard/stats

POST /api/candidates stores the candidate and sends the welcome email via SMTP
(local Mailpit by default; set SMTP_* env vars for a real relay).
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone

import azure.functions as func

from src.adapters.registry import get_candidate_repo, get_email_sender, get_storage
from src.config import get_settings
from src.db import ping
from src.domain.candidates import validate_new_candidate
from src.domain.welcome import build_welcome_email
from src.services.auth import authenticate

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


def _json(payload, status_code: int = 200) -> func.HttpResponse:
    return func.HttpResponse(
        json.dumps(payload, ensure_ascii=False),
        status_code=status_code,
        mimetype="application/json",
        charset="utf-8",
    )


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
