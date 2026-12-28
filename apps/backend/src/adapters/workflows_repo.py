"""PostgreSQL repository for the HR workflow modules.

Covers:
  * Document Review  — latest required documents + review actions
  * Approvals        — sequential levels + approve / reject / return / reopen
  * Settings         — hr_settings singleton row
  * Reports          — aggregate queries over candidates / documents / approvals

Document or approval actions recompute the candidate's status and stage so the
Dashboard, Candidates pipeline and Reports stay consistent.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from src.config import get_settings
from src.db import connect
from src.domain.workflows import (
    SETTINGS_DEFAULTS,
    approval_action,
    approval_plan,
    derive_workflow_state,
    doc_label,
    document_action,
    next_approval_level,
    normalize_report_range,
    stored_document_note,
    validate_settings,
)


def _iso(value: Any) -> str | None:
    return value.isoformat(timespec="seconds") if value is not None else None


def _audit(
    cur,
    *,
    actor: str,
    action: str,
    object_type: str,
    object_id: str,
    candidate_id: str | None = None,
    before: dict | None = None,
    after: dict | None = None,
) -> None:
    from psycopg.types.json import Jsonb

    cur.execute(
        """
        insert into audit_events (actor, action, object_type, object_id, candidate_id, before, after)
        values (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            actor,
            action,
            object_type,
            object_id,
            candidate_id,
            Jsonb(before) if before is not None else None,
            Jsonb(after) if after is not None else None,
        ),
    )


def _range_where(range_key: str, alias: str = "c") -> str:
    if range_key == "30d":
        return f"{alias}.created_at >= now() - interval '30 days'"
    if range_key == "month":
        return f"date_trunc('month', {alias}.created_at) = date_trunc('month', now())"
    return "true"


def _recompute_candidate_state(cur, candidate_id: str) -> dict | None:
    """Derive and persist candidate.status/stage from documents + approvals."""
    cur.execute(
        """
        select
            count(*)::int as total,
            count(*) filter (where status = 'STAGED')::int as staged,
            count(*) filter (where status = 'VERIFIED')::int as verified,
            count(*) filter (where status in ('REVIEW', 'VALIDATING'))::int as in_review,
            count(*) filter (where status = 'CLARIFY')::int as clarify,
            count(*) filter (where status = 'REJECTED')::int as rejected
        from documents
        where candidate_id = %s and is_latest and is_required
        """,
        (candidate_id,),
    )
    docs = dict(cur.fetchone() or {})

    cur.execute(
        """
        select
            count(*) filter (where status <> 'SKIPPED')::int as total,
            count(*) filter (where status = 'APPROVED')::int as approved,
            count(*) filter (where status = 'PENDING')::int as pending
        from approvals
        where candidate_id = %s
        """,
        (candidate_id,),
    )
    approvals = dict(cur.fetchone() or {})

    status, stage = derive_workflow_state(docs, approvals)
    cur.execute(
        "update candidates set status = %s, stage = %s, updated_at = now() where id = %s",
        (status, stage, candidate_id),
    )
    cur.execute(
        "select id, name, status, stage from candidates where id = %s",
        (candidate_id,),
    )
    row = cur.fetchone()
    return dict(row) if row else None


# --------------------------------------------------------------------------- documents

_SELECT_DOCS = """
select
    d.id,
    d.candidate_id,
    d.doc_type,
    d.version,
    d.status,
    d.is_required,
    d.review_note,
    d.reviewed_by,
    d.reviewed_at,
    d.agent_confidence,
    d.created_at,
    d.updated_at,
    c.name as candidate_name,
    c.email as candidate_email,
    c.position as candidate_position,
    c.client as candidate_client,
    c.hiring_type as candidate_hiring_type,
    c.status as candidate_status,
    c.stage as candidate_stage
from documents d
join candidates c on c.id = d.candidate_id
"""

_DOC_ORDER = """
order by
    case d.status
        when 'REVIEW' then 0
        when 'VALIDATING' then 0
        when 'CLARIFY' then 1
        when 'STAGED' then 2
        when 'REJECTED' then 3
        else 4
    end,
    d.updated_at desc,
    c.name asc,
    d.doc_type asc
"""


def _doc_item(row: dict) -> dict:
    return {
        "id": row["id"],
        "candidateId": row["candidate_id"],
        "candidateName": row["candidate_name"],
        "candidateEmail": row["candidate_email"],
        "candidatePosition": row["candidate_position"],
        "candidateClient": row["candidate_client"],
        "candidateHiringType": row["candidate_hiring_type"],
        "candidateStatus": row["candidate_status"],
        "candidateStage": row["candidate_stage"],
        "docType": row["doc_type"],
        "docLabel": doc_label(row["doc_type"]),
        "version": int(row["version"]),
        "status": row["status"],
        "isRequired": bool(row["is_required"]),
        "reviewNote": row["review_note"],
        "reviewedBy": row["reviewed_by"],
        "reviewedAt": _iso(row["reviewed_at"]),
        "agentConfidence": (
            float(row["agent_confidence"]) if row.get("agent_confidence") is not None else None
        ),
        "createdAt": _iso(row["created_at"]),
        "updatedAt": _iso(row["updated_at"]),
    }


def _doc_summary(row: dict | None) -> dict:
    row = row or {}
    return {
        "total": int(row.get("total") or 0),
        "verified": int(row.get("verified") or 0),
        "inReview": int(row.get("in_review") or 0),
        "awaitingUpload": int(row.get("awaiting_upload") or 0),
        "clarification": int(row.get("clarification") or 0),
        "rejected": int(row.get("rejected") or 0),
    }


_DOC_SUMMARY_SQL = """
select
    count(*)::int as total,
    count(*) filter (where status = 'VERIFIED')::int as verified,
    count(*) filter (where status in ('REVIEW', 'VALIDATING'))::int as in_review,
    count(*) filter (where status = 'STAGED')::int as awaiting_upload,
    count(*) filter (where status = 'CLARIFY')::int as clarification,
    count(*) filter (where status = 'REJECTED')::int as rejected
from documents
where is_latest and is_required
"""


# --------------------------------------------------------------------------- approvals

_SELECT_APPROVALS = """
select
    a.id,
    a.candidate_id,
    a.level,
    a.level_name,
    a.owner_role,
    a.rule_reason,
    a.opened_at,
    a.due_at,
    a.status,
    a.decision,
    a.comment,
    a.decided_at,
    a.decided_by,
    c.name as candidate_name,
    c.email as candidate_email,
    c.position as candidate_position,
    c.client as candidate_client,
    c.hiring_type as candidate_hiring_type,
    c.status as candidate_status,
    c.stage as candidate_stage
from approvals a
join candidates c on c.id = a.candidate_id
"""

_APPROVAL_ORDER = """
order by
    case a.status
        when 'PENDING' then 0
        when 'RETURNED' then 1
        when 'REJECTED' then 2
        else 3
    end,
    a.due_at asc nulls last,
    a.id desc
"""


def _approval_item(row: dict) -> dict:
    return {
        "id": int(row["id"]),
        "candidateId": row["candidate_id"],
        "candidateName": row["candidate_name"],
        "candidateEmail": row["candidate_email"],
        "candidatePosition": row["candidate_position"],
        "candidateClient": row["candidate_client"],
        "candidateHiringType": row["candidate_hiring_type"],
        "candidateStatus": row["candidate_status"],
        "candidateStage": row["candidate_stage"],
        "level": int(row["level"]),
        "levelName": row["level_name"] or f"Level {row['level']}",
        "ownerRole": row["owner_role"],
        "ruleReason": row["rule_reason"],
        "openedAt": _iso(row["opened_at"]),
        "dueAt": _iso(row["due_at"]),
        "status": row["status"],
        "decision": row["decision"],
        "comment": row["comment"],
        "decidedAt": _iso(row["decided_at"]),
        "decidedBy": row["decided_by"],
    }


def _approval_summary(row: dict | None) -> dict:
    row = row or {}
    return {
        "total": int(row.get("total") or 0),
        "pending": int(row.get("pending") or 0),
        "approved": int(row.get("approved") or 0),
        "rejected": int(row.get("rejected") or 0),
        "returned": int(row.get("returned") or 0),
    }


_APPROVAL_SUMMARY_SQL = """
select
    count(*) filter (where status <> 'SKIPPED')::int as total,
    count(*) filter (where status = 'PENDING')::int as pending,
    count(*) filter (where status = 'APPROVED')::int as approved,
    count(*) filter (where status = 'REJECTED')::int as rejected,
    count(*) filter (where status = 'RETURNED')::int as returned
from approvals
"""


# --------------------------------------------------------------------------- settings

_SETTINGS_SELECT = "select * from hr_settings where id = 1"


def _settings_values(row: dict) -> dict:
    cutoff = row.get("joining_cutoff")
    if hasattr(cutoff, "strftime"):
        cutoff_text = cutoff.strftime("%H:%M")
    else:
        cutoff_text = str(cutoff or "18:00")[:5]
    return {
        "workspaceName": row.get("workspace_name", SETTINGS_DEFAULTS["workspaceName"]),
        "hrTeamName": row.get("hr_team_name", SETTINGS_DEFAULTS["hrTeamName"]),
        "hrContactName": row.get("hr_contact_name", SETTINGS_DEFAULTS["hrContactName"]),
        "hrContactEmail": row.get("hr_contact_email", SETTINGS_DEFAULTS["hrContactEmail"]),
        "timezone": row.get("timezone", SETTINGS_DEFAULTS["timezone"]),
        "defaultLocation": row.get("default_location", SETTINGS_DEFAULTS["defaultLocation"]),
        "joiningCutoff": cutoff_text,
        "defaultSlaProfile": row.get("default_sla_profile", SETTINGS_DEFAULTS["defaultSlaProfile"]),
        "notifyEmail": bool(row.get("notify_email", True)),
        "notifyApprovals": bool(row.get("notify_approvals", True)),
        "notifyDocuments": bool(row.get("notify_documents", True)),
        "notifyWeeklyDigest": bool(row.get("notify_weekly_digest", False)),
    }


def _settings_payload(row: dict) -> dict:
    return {
        "settings": _settings_values(row),
        "updatedAt": _iso(row.get("updated_at")),
        "updatedBy": row.get("updated_by"),
    }


class PostgresWorkflowRepository:
    def __init__(self, dsn: str | None = None):
        self.dsn = dsn or get_settings().pg_dsn
        self._ensure()

    def _ensure(self) -> None:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            for table in ("documents", "approvals", "hr_settings"):
                cur.execute("select to_regclass(%s) as reg", (f"public.{table}",))
                if not cur.fetchone()["reg"]:
                    raise RuntimeError(f"{table} table missing - run python scripts\\db_init.py")
            cur.execute(
                "select count(*)::int as n from information_schema.columns "
                "where table_name = 'documents' "
                "and column_name in ('is_required', 'review_note', 'reviewed_by', "
                "'reviewed_at', 'agent_confidence')"
            )
            if int(cur.fetchone()["n"]) < 5:
                raise RuntimeError("documents workflow columns missing - run python scripts\\db_init.py")

    # ---------------------------------------------------------------- documents
    def list_documents(self, status: str = "ALL", search: str = "") -> dict:
        clauses = ["d.is_latest = true", "d.is_required = true"]
        params: list[Any] = []

        status_key = str(status or "ALL").strip().upper()
        if status_key == "IN_REVIEW":
            clauses.append("d.status in ('REVIEW', 'VALIDATING')")
        elif status_key in {"STAGED", "VERIFIED", "CLARIFY", "REJECTED", "REVIEW", "VALIDATING"}:
            clauses.append("d.status = %s")
            params.append(status_key)

        needle = str(search or "").strip()
        if needle:
            pattern = f"%{needle}%"
            clauses.append(
                "("
                "c.name ilike %s or c.email ilike %s or c.id ilike %s or "
                "c.position ilike %s or c.client ilike %s or d.doc_type ilike %s or "
                "replace(d.doc_type, '_', ' ') ilike %s"
                ")"
            )
            params.extend([pattern] * 7)

        where = " where " + " and ".join(clauses)
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(_SELECT_DOCS + where + _DOC_ORDER, params)
            items = [_doc_item(row) for row in cur.fetchall()]
            cur.execute(_DOC_SUMMARY_SQL)
            summary = _doc_summary(cur.fetchone())
        return {"items": items, "summary": summary}

    def update_document(
        self, document_id: str, action: str, note: str | None = None, actor: str = "Ravi Menon"
    ) -> tuple[dict | None, tuple[str, int] | None]:
        clean_actor = (actor or "").strip() or "Ravi Menon"
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                _SELECT_DOCS + " where d.id = %s and d.is_latest = true for update of d",
                (document_id,),
            )
            row = cur.fetchone()
            if not row:
                return None, ("Document not found", 404)

            new_status, error, http_status = document_action(action, row["status"], note)
            if error or not new_status:
                return None, (error or "Invalid document action", http_status)

            review_note = stored_document_note(new_status, note)
            cur.execute(
                """
                update documents
                set status = %s, review_note = %s, reviewed_by = %s,
                    reviewed_at = now(), updated_at = now()
                where id = %s
                """,
                (new_status, review_note, clean_actor, document_id),
            )
            candidate = _recompute_candidate_state(cur, row["candidate_id"])
            _audit(
                cur,
                actor=clean_actor,
                action=f"DOCUMENT_{str(action).strip().upper()}",
                object_type="document",
                object_id=document_id,
                candidate_id=row["candidate_id"],
                before={"status": row["status"], "reviewNote": row["review_note"]},
                after={"status": new_status, "reviewNote": review_note},
            )
            cur.execute(_SELECT_DOCS + " where d.id = %s", (document_id,))
            updated = _doc_item(cur.fetchone())
        return {"document": updated, "candidate": candidate}, None

    # ---------------------------------------------------------------- approvals
    def list_approvals(self, status: str = "ALL", search: str = "") -> dict:
        clauses: list[str] = []
        params: list[Any] = []

        status_key = str(status or "ALL").strip().upper()
        if status_key in {"PENDING", "APPROVED", "REJECTED", "RETURNED"}:
            clauses.append("a.status = %s")
            params.append(status_key)

        needle = str(search or "").strip()
        if needle:
            pattern = f"%{needle}%"
            clauses.append(
                "("
                "c.name ilike %s or c.email ilike %s or c.id ilike %s or "
                "c.position ilike %s or c.client ilike %s or c.hiring_type ilike %s or "
                "a.level_name ilike %s or a.rule_reason ilike %s"
                ")"
            )
            params.extend([pattern] * 8)

        where = (" where " + " and ".join(clauses)) if clauses else ""
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(_SELECT_APPROVALS + where + _APPROVAL_ORDER, params)
            items = [_approval_item(row) for row in cur.fetchall()]
            cur.execute(_APPROVAL_SUMMARY_SQL)
            summary = _approval_summary(cur.fetchone())
        return {
            "items": items,
            "summary": summary,
            "plan": [dict(step) for step in approval_plan()],
        }

    def update_approval(
        self, approval_id: int, action: str, comment: str | None = None, actor: str = "Ravi Menon"
    ) -> tuple[dict | None, tuple[str, int] | None]:
        clean_actor = (actor or "").strip() or "Ravi Menon"
        clean_comment = str(comment or "").strip() or None

        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                _SELECT_APPROVALS + " where a.id = %s for update of a",
                (approval_id,),
            )
            row = cur.fetchone()
            if not row:
                return None, ("Approval not found", 404)

            new_status, decision, error, http_status = approval_action(
                action, row["status"], comment
            )
            if error or not new_status:
                return None, (error or "Invalid approval action", http_status)

            if new_status == "PENDING":
                # REOPEN: put the step back in the queue and clear the old decision.
                cur.execute(
                    """
                    update approvals
                    set status = 'PENDING', decision = null, comment = null,
                        decided_at = null, decided_by = null
                    where id = %s
                    """,
                    (approval_id,),
                )
            else:
                cur.execute(
                    """
                    update approvals
                    set status = %s, decision = %s, comment = %s,
                        decided_at = now(), decided_by = %s
                    where id = %s
                    """,
                    (new_status, decision, clean_comment, clean_actor, approval_id),
                )

            activated_next: dict | None = None
            if new_status == "APPROVED":
                next_step = next_approval_level(int(row["level"]))
                if next_step:
                    cur.execute(
                        "select 1 from approvals where candidate_id = %s and level = %s",
                        (row["candidate_id"], next_step["level"]),
                    )
                    if not cur.fetchone():
                        cur.execute(
                            """
                            insert into approvals (
                                candidate_id, level, level_name, owner_role, rule_reason,
                                opened_at, due_at, status
                            )
                            values (%s, %s, %s, %s, %s, now(), now() + interval '48 hours', 'PENDING')
                            on conflict (candidate_id, level) do nothing
                            """,
                            (
                                row["candidate_id"],
                                next_step["level"],
                                next_step["levelName"],
                                next_step["ownerRole"],
                                next_step["ruleReason"],
                            ),
                        )
                        cur.execute(
                            _SELECT_APPROVALS + " where a.candidate_id = %s and a.level = %s",
                            (row["candidate_id"], next_step["level"]),
                        )
                        next_row = cur.fetchone()
                        if next_row:
                            activated_next = _approval_item(next_row)

            candidate = _recompute_candidate_state(cur, row["candidate_id"])
            _audit(
                cur,
                actor=clean_actor,
                action=f"APPROVAL_{str(action).strip().upper()}",
                object_type="approval",
                object_id=str(approval_id),
                candidate_id=row["candidate_id"],
                before={"status": row["status"], "comment": row["comment"]},
                after={"status": new_status, "comment": clean_comment},
            )
            cur.execute(_SELECT_APPROVALS + " where a.id = %s", (approval_id,))
            updated = _approval_item(cur.fetchone())
        return {"approval": updated, "candidate": candidate, "nextApproval": activated_next}, None

    # ---------------------------------------------------------------- settings
    def get_settings(self) -> dict:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(_SETTINGS_SELECT)
            row = cur.fetchone()
            if row is None:
                cur.execute("insert into hr_settings (id) values (1) on conflict (id) do nothing")
                cur.execute(_SETTINGS_SELECT)
                row = cur.fetchone()
        return _settings_payload(row or {})

    def update_settings(
        self, payload: dict, actor: str = "Ravi Menon"
    ) -> tuple[dict | None, list[str]]:
        clean_actor = (actor or "").strip() or "Ravi Menon"
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(_SETTINGS_SELECT)
            row = cur.fetchone()
            if row is None:
                cur.execute("insert into hr_settings (id) values (1) on conflict (id) do nothing")
                cur.execute(_SETTINGS_SELECT)
                row = cur.fetchone()

            current = _settings_values(row or {})
            merged, errors = validate_settings(payload, base=current)
            if errors or merged is None:
                return None, errors or ["Invalid settings payload"]

            cur.execute(
                """
                update hr_settings
                set workspace_name = %s,
                    hr_team_name = %s,
                    hr_contact_name = %s,
                    hr_contact_email = %s,
                    timezone = %s,
                    default_location = %s,
                    joining_cutoff = %s::time,
                    default_sla_profile = %s,
                    notify_email = %s,
                    notify_approvals = %s,
                    notify_documents = %s,
                    notify_weekly_digest = %s,
                    updated_at = now(),
                    updated_by = %s
                where id = 1
                returning *
                """,
                (
                    merged["workspaceName"],
                    merged["hrTeamName"],
                    merged["hrContactName"],
                    merged["hrContactEmail"],
                    merged["timezone"],
                    merged["defaultLocation"],
                    merged["joiningCutoff"],
                    merged["defaultSlaProfile"],
                    merged["notifyEmail"],
                    merged["notifyApprovals"],
                    merged["notifyDocuments"],
                    merged["notifyWeeklyDigest"],
                    clean_actor,
                ),
            )
            updated_row = cur.fetchone()
            _audit(
                cur,
                actor=clean_actor,
                action="SETTINGS_UPDATE",
                object_type="settings",
                object_id="1",
                before=current,
                after=merged,
            )
        return _settings_payload(updated_row or {}), []

    # ---------------------------------------------------------------- reports
    def report_summary(self, range_key: str = "all") -> dict:
        rng = normalize_report_range(range_key)
        where = _range_where(rng, "c")

        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                f"""
                select
                    count(*)::int as candidates,
                    count(*) filter (where c.status = 'Completed')::int as completed,
                    count(*) filter (where c.status = 'In Progress')::int as in_progress,
                    count(*) filter (where c.status = 'Draft')::int as draft
                from candidates c
                where {where}
                """
            )
            cand = dict(cur.fetchone() or {})

            cur.execute(
                f"""
                select
                    count(*)::int as total,
                    count(*) filter (where d.status = 'VERIFIED')::int as verified,
                    count(*) filter (where d.status in ('REVIEW', 'VALIDATING'))::int as in_review,
                    count(*) filter (where d.status = 'STAGED')::int as awaiting,
                    count(*) filter (where d.status = 'CLARIFY')::int as clarification,
                    count(*) filter (where d.status = 'REJECTED')::int as rejected
                from documents d
                join candidates c on c.id = d.candidate_id
                where d.is_latest and d.is_required and {where}
                """
            )
            docs = dict(cur.fetchone() or {})

            cur.execute(
                f"""
                select
                    count(*)::int as total,
                    count(*) filter (where a.status = 'PENDING')::int as pending,
                    count(*) filter (where a.status = 'APPROVED')::int as approved,
                    count(*) filter (where a.status = 'REJECTED')::int as rejected,
                    count(*) filter (where a.status = 'RETURNED')::int as returned
                from approvals a
                join candidates c on c.id = a.candidate_id
                where a.status <> 'SKIPPED' and {where}
                """
            )
            appr = dict(cur.fetchone() or {})

            cur.execute(
                f"""
                select c.stage, count(*)::int as count
                from candidates c
                where {where}
                group by c.stage
                order by count desc, c.stage asc
                """
            )
            by_stage = [
                {"stage": r["stage"], "count": int(r["count"])} for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                select c.client, count(*)::int as count
                from candidates c
                where {where}
                group by c.client
                order by count desc, c.client asc
                """
            )
            by_client = [
                {"client": r["client"], "count": int(r["count"])} for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                select c.hiring_type, count(*)::int as count
                from candidates c
                where {where}
                group by c.hiring_type
                order by count desc, c.hiring_type asc
                """
            )
            by_hiring = [
                {"hiringType": r["hiring_type"], "count": int(r["count"])}
                for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                select
                    to_char(date_trunc('month', c.created_at), 'YYYY-MM') as month,
                    to_char(date_trunc('month', c.created_at), 'Mon YYYY') as label,
                    count(*)::int as count
                from candidates c
                where {where}
                group by 1, 2
                order by 1
                """
            )
            by_month = [
                {"month": r["month"], "label": r["label"], "count": int(r["count"])}
                for r in cur.fetchall()
            ]

            cur.execute(
                f"""
                select
                    d.doc_type,
                    count(*)::int as total,
                    count(*) filter (where d.status = 'VERIFIED')::int as verified,
                    count(*) filter (where d.status in ('REVIEW', 'VALIDATING'))::int as in_review,
                    count(*) filter (where d.status = 'STAGED')::int as awaiting,
                    count(*) filter (where d.status = 'CLARIFY')::int as clarification,
                    count(*) filter (where d.status = 'REJECTED')::int as rejected
                from documents d
                join candidates c on c.id = d.candidate_id
                where d.is_latest and d.is_required and {where}
                group by d.doc_type
                order by d.doc_type
                """
            )
            docs_by_type = [
                {
                    "docType": r["doc_type"],
                    "label": doc_label(r["doc_type"]),
                    "total": int(r["total"]),
                    "verified": int(r["verified"]),
                    "inReview": int(r["in_review"]),
                    "awaiting": int(r["awaiting"]),
                    "clarification": int(r["clarification"]),
                    "rejected": int(r["rejected"]),
                }
                for r in cur.fetchall()
            ]

        candidates = int(cand.get("candidates") or 0)
        completed = int(cand.get("completed") or 0)
        docs_total = int(docs.get("total") or 0)
        docs_verified = int(docs.get("verified") or 0)

        totals = {
            "candidates": candidates,
            "completed": completed,
            "inProgress": int(cand.get("in_progress") or 0),
            "draft": int(cand.get("draft") or 0),
            "completionRate": round(completed / candidates * 100, 1) if candidates else 0,
            "documentsTotal": docs_total,
            "documentsVerified": docs_verified,
            "documentsInReview": int(docs.get("in_review") or 0),
            "documentsAwaitingUpload": int(docs.get("awaiting") or 0),
            "documentsClarification": int(docs.get("clarification") or 0),
            "documentsRejected": int(docs.get("rejected") or 0),
            "documentVerificationRate": round(docs_verified / docs_total * 100, 1)
            if docs_total
            else 0,
            "approvalsTotal": int(appr.get("total") or 0),
            "approvalsPending": int(appr.get("pending") or 0),
            "approvalsApproved": int(appr.get("approved") or 0),
            "approvalsRejected": int(appr.get("rejected") or 0),
            "approvalsReturned": int(appr.get("returned") or 0),
        }

        return {
            "range": rng,
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "totals": totals,
            "byStage": by_stage,
            "byClient": by_client,
            "byHiringType": by_hiring,
            "byMonth": by_month,
            "documentsByType": docs_by_type,
        }

    def report_export_rows(self, range_key: str = "all") -> list[dict]:
        rng = normalize_report_range(range_key)
        where = _range_where(rng, "c")
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                f"""
                select
                    c.id, c.name, c.email, c.mobile, c.client, c.hiring_type,
                    c.position, c.stage, c.status, c.created_at,
                    coalesce(d.total, 0)::int as documents_total,
                    coalesce(d.verified, 0)::int as documents_verified,
                    coalesce(a.total, 0)::int as approvals_total,
                    coalesce(a.approved, 0)::int as approvals_approved
                from candidates c
                left join (
                    select
                        candidate_id,
                        count(*) filter (where is_latest and is_required)::int as total,
                        count(*) filter (where is_latest and is_required and status = 'VERIFIED')::int as verified
                    from documents
                    group by candidate_id
                ) d on d.candidate_id = c.id
                left join (
                    select
                        candidate_id,
                        count(*) filter (where status <> 'SKIPPED')::int as total,
                        count(*) filter (where status = 'APPROVED')::int as approved
                    from approvals
                    group by candidate_id
                ) a on a.candidate_id = c.id
                where {where}
                order by c.created_at desc, c.id desc
                """
            )
            return [dict(row) for row in cur.fetchall()]
