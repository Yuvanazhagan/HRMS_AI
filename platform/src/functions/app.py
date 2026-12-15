"""Azure Functions v2 entry points.

HTTP:
  GET  /api/health
  POST /api/extract          multipart file, or {"path": "data/inbox/x.txt"}
Durable (S1 skeleton, runs fully on Azurite):
  POST /api/flows            start an orchestration
  GET  /api/flows/{id}       status
  POST /api/flows/{id}/review  raise the human-approval event
"""

from __future__ import annotations

import json
from pathlib import Path

import azure.durable_functions as df
import azure.functions as func

from src.adapters.registry import get_ai, get_event_log, get_index, get_notifier, get_store
from src.services.extraction import run_document_set

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)
bp = df.Blueprint()

ROOT = Path(__file__).resolve().parents[2]


# ---------------------------------------------------------------- HTTP
@app.route(route="health", methods=["GET"])
def health(req: func.HttpRequest) -> func.HttpResponse:
    from src.config import get_settings

    s = get_settings()
    return func.HttpResponse(
        json.dumps(
            {
                "ok": True,
                "ai_auth": s.ai_auth,
                "model_fast": s.model_fast,
                "model_ocr": s.model_ocr,
                "storage": s.storage,
                "notify": s.notify,
                "eventlog": s.eventlog,
            },
            indent=2,
        ),
        mimetype="application/json",
    )


@app.route(route="extract", methods=["POST"])
def extract(req: func.HttpRequest) -> func.HttpResponse:
    try:
        pairs: list[tuple[str, bytes]] = []
        uploads = list(req.files.values()) if req.files else []
        if uploads:
            pairs = [(u.filename, u.read()) for u in uploads]
        else:
            body = req.get_json()
            raw_paths = body.get("paths") or ([body["path"]] if body.get("path") else [])
            for raw in raw_paths:
                p = Path(raw)
                if not p.is_absolute():
                    p = ROOT / p
                pairs.append((p.name, p.read_bytes()))
        if not pairs:
            raise ValueError('no files supplied - use multipart or {"paths": ["a.pdf", ...]}')
    except Exception as exc:  # noqa: BLE001
        return func.HttpResponse(f"bad request: {exc}", status_code=400)

    try:
        result = run_document_set(
            pairs,
            ai=get_ai(),
            store=get_store(),
            events=get_event_log(),
            index=get_index(),
            document_type_hint=req.params.get("type"),
        )
    except Exception as exc:  # noqa: BLE001
        return func.HttpResponse(f"extraction failed: {exc}", status_code=500)

    return func.HttpResponse(json.dumps(result, indent=2), mimetype="application/json")


# ---------------------------------------------------------------- Durable (S1)
@bp.orchestration_trigger(context_name="context")
def preboarding_flow(context: df.DurableOrchestrationContext):
    payload = context.get_input() or {}

    extraction = yield context.call_activity("extract_activity", payload)

    decision = {"approved": True, "note": "auto"}
    if extraction.get("needs_review"):
        # human gate: the orchestration parks here, cost-free, until a reviewer acts
        decision = yield context.wait_for_external_event("review_decision")

    if decision.get("approved"):
        yield context.call_activity(
            "notify_activity",
            {
                "to": payload.get("notify_to"),
                "subject": f"Preboarding: {extraction['extraction']['filename']} approved",
                "body": f"Doc {extraction['extraction']['doc_id']} cleared review.",
            },
        )

    return {"doc_id": extraction["extraction"]["doc_id"], "decision": decision}


@app.activity_trigger(input_name="payload")
def extract_activity(payload: dict) -> dict:
    raw_paths = payload.get("paths") or [payload["path"]]
    pairs = []
    for raw in raw_paths:
        p = Path(raw)
        if not p.is_absolute():
            p = ROOT / p
        pairs.append((p.name, p.read_bytes()))
    return run_document_set(
        pairs,
        ai=get_ai(),
        store=get_store(),
        events=get_event_log(),
        index=get_index(),
        document_type_hint=payload.get("type"),
    )


@app.activity_trigger(input_name="payload")
def notify_activity(payload: dict) -> str:
    return get_notifier().send(
        to=payload.get("to") or "hr@local.test",
        subject=payload["subject"],
        body=payload["body"],
    )


@app.route(route="flows", methods=["POST"])
@app.durable_client_input(client_name="client")
async def start_flow(req: func.HttpRequest, client) -> func.HttpResponse:
    body = req.get_json()
    instance_id = await client.start_new("preboarding_flow", None, body)
    return client.create_check_status_response(req, instance_id)


@app.route(route="flows/{instance_id}/review", methods=["POST"])
@app.durable_client_input(client_name="client")
async def review_flow(req: func.HttpRequest, client) -> func.HttpResponse:
    instance_id = req.route_params["instance_id"]
    decision = req.get_json()
    await client.raise_event(instance_id, "review_decision", decision)
    return func.HttpResponse(f"event raised for {instance_id}", status_code=202)


app.register_blueprint(bp)
