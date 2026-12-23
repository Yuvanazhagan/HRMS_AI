"""PostgreSQL candidate repository (``candidates`` table from db/migrations/001_init.sql)."""

from __future__ import annotations

import hashlib
from datetime import date, datetime

from src.config import get_settings
from src.db import connect
from src.domain.candidates import new_candidate_id
from src.domain.workflows import APPROVAL_PLAN, required_doc_types

# Enriched candidate select: workflow counters come from the latest required
# documents and approval rows so the dashboard can show real progress.
_SELECT_CANDIDATES = """
select
    c.*,
    coalesce(d.total, 0)::int as documents_total,
    coalesce(d.verified, 0)::int as documents_verified,
    coalesce(d.in_review, 0)::int as documents_in_review,
    coalesce(d.pending_upload, 0)::int as documents_pending_upload,
    coalesce(a.total, 0)::int as approvals_total,
    coalesce(a.approved, 0)::int as approvals_approved,
    coalesce(a.pending, 0)::int as approvals_pending
from candidates c
left join (
    select
        candidate_id,
        count(*) filter (where is_latest and is_required)::int as total,
        count(*) filter (where is_latest and is_required and status = 'VERIFIED')::int as verified,
        count(*) filter (where is_latest and is_required and status in ('REVIEW', 'VALIDATING'))::int as in_review,
        count(*) filter (where is_latest and is_required and status in ('STAGED', 'CLARIFY'))::int as pending_upload
    from documents
    group by candidate_id
) d on d.candidate_id = c.id
left join (
    select
        candidate_id,
        count(*) filter (where status <> 'SKIPPED')::int as total,
        count(*) filter (where status = 'APPROVED')::int as approved,
        count(*) filter (where status = 'PENDING')::int as pending
    from approvals
    group by candidate_id
) a on a.candidate_id = c.id
"""

# API field name -> candidates table column (for optional attributes)
COLUMN_MAP = {
    "clientId": "client_id",
    "clientType": "client_type",
    "location": "location",
    "experienceLevel": "experience_level",
    "joiningDate": "joining_date",
    "offerDate": "offer_date",
    "urgentRequirement": "urgent_requirement",
    "criticalHiring": "critical_hiring",
    "slaProfile": "sla_profile",
    "configVersion": "config_version",
}


def _parse_date(value) -> date | None:
    if value in (None, ""):
        return None
    if isinstance(value, date):
        return value
    text = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Unrecognised date format: {value!r} (expected YYYY-MM-DD)")


def _row_to_dict(row: dict) -> dict:
    created = row["created_at"]
    out = {
        "id": row["id"],
        "name": row["name"],
        "mobile": row["mobile"],
        "email": row["email"],
        "client": row["client"],
        "hiringType": row["hiring_type"],
        "position": row["position"],
        "stage": row["stage"],
        "status": row["status"],
        "createdAt": created.strftime("%d/%m/%Y"),
        "createdAtIso": created.isoformat(timespec="seconds"),
        "updatedAt": row["updated_at"].isoformat(timespec="seconds"),
        "personalInfo": row["personal_info"],
    }
    optional = {
        "clientId": row.get("client_id"),
        "clientType": row.get("client_type"),
        "location": row.get("location"),
        "experienceLevel": row.get("experience_level"),
        "joiningDate": row["joining_date"].isoformat() if row.get("joining_date") else None,
        "offerDate": row["offer_date"].isoformat() if row.get("offer_date") else None,
        "urgentRequirement": row.get("urgent_requirement"),
        "criticalHiring": row.get("critical_hiring"),
        "slaProfile": row.get("sla_profile"),
        "configVersion": row.get("config_version"),
    }
    for key, value in optional.items():
        if value not in (None, False, ""):
            out[key] = value
    out.update(
        {
            "documentsTotal": int(row.get("documents_total") or 0),
            "documentsVerified": int(row.get("documents_verified") or 0),
            "documentsInReview": int(row.get("documents_in_review") or 0),
            "documentsPendingUpload": int(row.get("documents_pending_upload") or 0),
            "approvalsTotal": int(row.get("approvals_total") or 0),
            "approvalsApproved": int(row.get("approvals_approved") or 0),
            "approvalsPending": int(row.get("approvals_pending") or 0),
        }
    )
    return out


class PostgresCandidateRepository:
    def __init__(self, dsn: str | None = None):
        self.dsn = dsn or get_settings().pg_dsn
        self._ensure()

    def _ensure(self) -> None:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute("select to_regclass('public.candidates') as reg")
            row = cur.fetchone()
            if not row or row["reg"] is None:
                raise RuntimeError("candidates table missing - run python scripts\\db_init.py")
            cur.execute(
                "select count(*)::int as n from information_schema.columns "
                "where table_name = 'documents' "
                "and column_name in ('is_required', 'review_note', 'reviewed_by', 'reviewed_at')"
            )
            if int(cur.fetchone()["n"]) < 4:
                raise RuntimeError("documents workflow columns missing - run python scripts\\db_init.py")

    # ---------------------------------------------------------------- reads
    def list(self) -> list[dict]:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(_SELECT_CANDIDATES + " order by c.created_at desc, c.id desc")
            return [_row_to_dict(r) for r in cur.fetchall()]

    def get(self, candidate_id: str) -> dict | None:
        if not candidate_id:
            return None
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                _SELECT_CANDIDATES + " where upper(c.id) = upper(%s)",
                (candidate_id.strip(),),
            )
            row = cur.fetchone()
            return _row_to_dict(row) if row else None

    def stats(self) -> dict:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                """
                select
                    count(*) as total,
                    count(*) filter (where status = 'Draft') as draft,
                    count(*) filter (where status = 'In Progress') as in_progress,
                    count(*) filter (where status = 'Completed') as completed
                from candidates
                """
            )
            row = cur.fetchone()
            cur.execute(
                "select coalesce(nullif(stage, ''), 'Unknown') as stage, count(*) as n "
                "from candidates group by 1 order by 1"
            )
            by_stage = {r["stage"]: int(r["n"]) for r in cur.fetchall()}
        return {
            "total": int(row["total"]),
            "draft": int(row["draft"]),
            "inProgress": int(row["in_progress"]),
            "completed": int(row["completed"]),
            "byStage": by_stage,
        }

    # ---------------------------------------------------------------- writes
    @staticmethod
    def _seed_workflow(cur, candidate_id: str, experience_level: str | None) -> None:
        """Create the required document checklist and initial approval row."""
        for doc_type in required_doc_types(experience_level):
            doc_id = hashlib.md5(f"{candidate_id}:{doc_type}:v1".encode("utf-8")).hexdigest()
            cur.execute(
                """
                insert into documents (
                    id, candidate_id, doc_type, version, status,
                    is_latest, is_required, created_at, updated_at
                )
                values (%s, %s, %s, 1, 'STAGED', true, true, now(), now())
                on conflict (candidate_id, doc_type, version) do nothing
                """,
                (doc_id, candidate_id, doc_type),
            )

        first = APPROVAL_PLAN[0]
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
                candidate_id,
                first["level"],
                first["levelName"],
                first["ownerRole"],
                first["ruleReason"],
            ),
        )

    def create(self, payload: dict) -> dict:
        from psycopg.types.json import Jsonb

        values = {
            "name": str(payload["name"]).strip(),
            "mobile": str(payload["mobile"]).strip(),
            "email": str(payload["email"]).strip(),
            "client": str(payload["client"]).strip(),
            "hiring_type": str(payload["hiringType"]).strip(),
            "position": str(payload["position"]).strip(),
            "stage": "Candidate Created",
            "status": "Draft",
            "client_id": payload.get("clientId"),
            "client_type": payload.get("clientType"),
            "location": payload.get("location"),
            "experience_level": (str(payload["experienceLevel"]).strip().lower()
                                 if payload.get("experienceLevel") else None),
            "joining_date": _parse_date(payload.get("joiningDate")),
            "offer_date": _parse_date(payload.get("offerDate")),
            "urgent_requirement": bool(payload.get("urgentRequirement")),
            "critical_hiring": bool(payload.get("criticalHiring")),
            "sla_profile": (str(payload["slaProfile"]).strip().upper()
                            if payload.get("slaProfile") else None),
            "config_version": payload.get("configVersion"),
            "personal_info": Jsonb(payload["personalInfo"]) if payload.get("personalInfo") is not None else None,
        }
        cols = ", ".join(values.keys())
        placeholders = ", ".join(["%s"] * len(values))
        with connect(self.dsn) as conn, conn.cursor() as cur:
            for _ in range(5):
                candidate_id = str(payload.get("id") or "").strip() or new_candidate_id()
                try:
                    cur.execute(
                        f"insert into candidates (id, {cols}) values (%s, {placeholders}) returning *",
                        (candidate_id, *values.values()),
                    )
                    row = cur.fetchone()
                    self._seed_workflow(cur, row["id"], row.get("experience_level"))
                    conn.commit()
                    return self.get(row["id"]) or _row_to_dict(row)
                except Exception as exc:  # noqa: BLE001 - retry only on PK collision
                    conn.rollback()
                    if "duplicate key" in str(exc).lower() and not payload.get("id"):
                        continue
                    raise
        raise RuntimeError("could not allocate a unique candidate id")
