"""PostgreSQL candidate repository (``candidates`` table from db/migrations/001_init.sql)."""

from __future__ import annotations

from datetime import date, datetime

from src.config import get_settings
from src.db import connect
from src.domain.candidates import new_candidate_id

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

    # ---------------------------------------------------------------- reads
    def list(self) -> list[dict]:
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute("select * from candidates order by created_at desc, id desc")
            return [_row_to_dict(r) for r in cur.fetchall()]

    def get(self, candidate_id: str) -> dict | None:
        if not candidate_id:
            return None
        with connect(self.dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "select * from candidates where upper(id) = upper(%s)",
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
                    conn.commit()
                    return _row_to_dict(row)
                except Exception as exc:  # noqa: BLE001 - retry only on PK collision
                    conn.rollback()
                    if "duplicate key" in str(exc).lower() and not payload.get("id"):
                        continue
                    raise
        raise RuntimeError("could not allocate a unique candidate id")
