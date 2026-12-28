"""PostgreSQL fixture tests for data migrations (skipped when DB is not ready)."""

from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import dict_row

from src.config import get_settings
from src.db import connect

ROOT = Path(__file__).resolve().parents[1]
MIGRATION_004 = ROOT / "db" / "migrations" / "004_approval_chain.sql"
MIGRATION_006 = ROOT / "db" / "migrations" / "006_approval_matrix_config.sql"

BASE_DOC_TYPES = (
    "pan_card",
    "aadhaar",
    "resume",
    "education",
    "address_proof",
    "passport_photo",
    "bgv_form",
)


def _dsn() -> str:
    dsn = get_settings().pg_dsn
    if not dsn:
        pytest.skip("PG_DSN not configured")
    try:
        with connect(dsn) as conn, conn.cursor() as cur:
            cur.execute("select 1")
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not ready: {exc}")
    return dsn


def _new_id() -> str:
    return "TS-MIG" + uuid.uuid4().hex[:6].upper()


def _seed_legacy_candidate(
    dsn: str,
    *,
    status: str,
    stage: str,
    level2_status: str,
) -> str:
    """Create a candidate with the old 2-level (Hiring Manager -> HR) approval rows."""
    cid = _new_id()
    with connect(dsn) as conn, conn.cursor() as cur:
        cur.execute(
            "insert into candidates "
            "(id, name, mobile, email, client, hiring_type, position, stage, status, experience_level) "
            "values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (
                cid,
                "Legacy Migration Candidate",
                "9876500099",
                f"legacy-{uuid.uuid4().hex[:6]}@example.com",
                "Client A",
                "Client",
                "Migration Analyst",
                stage,
                status,
                "fresher",
            ),
        )
        for doc_type in BASE_DOC_TYPES:
            doc_id = hashlib.md5(f"{cid}:{doc_type}:v1".encode("utf-8")).hexdigest()
            cur.execute(
                "insert into documents "
                "(id, candidate_id, doc_type, version, status, is_latest, is_required, reviewed_by, reviewed_at) "
                "values (%s, %s, %s, 1, 'VERIFIED', true, true, 'Legacy HR', now())",
                (doc_id, cid, doc_type),
            )
        cur.execute(
            "insert into approvals "
            "(candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, "
            "status, decision, comment, decided_at, decided_by) "
            "values (%s, 1, 'Hiring Manager', 'hiring_manager', 'Default approval matrix - level 1', "
            "now() - interval '3 days', now() - interval '2 days', 'APPROVED', 'APPROVED', "
            "'Looks good', now() - interval '2 days', 'Legacy Manager')",
            (cid,),
        )
        cur.execute(
            "insert into approvals "
            "(candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, "
            "status, decision, comment, decided_at, decided_by) "
            "values (%s, 2, 'HR', 'hr', 'Default approval matrix - level 2', "
            "now() - interval '2 days', now() - interval '1 day', %s, %s, %s, "
            "case when %s::text = 'APPROVED' then now() - interval '1 day' else null end, "
            "case when %s::text = 'APPROVED' then 'Legacy HR' else null end)",
            (
                cid,
                level2_status,
                "APPROVED" if level2_status == "APPROVED" else None,
                "Cleared by HR" if level2_status == "APPROVED" else None,
                level2_status,
                level2_status,
            ),
        )
    return cid


def _delete_candidates(dsn: str, candidate_ids: list[str]) -> None:
    with connect(dsn) as conn, conn.cursor() as cur:
        cur.execute("delete from candidates where id = any(%s)", (candidate_ids,))


def _run_migration(dsn: str, path: Path) -> None:
    script = path.read_text(encoding="utf-8")
    with psycopg.connect(dsn, autocommit=True, connect_timeout=8, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(script)


def test_approval_chain_migration_backfills_legacy_data_and_is_idempotent():
    dsn = _dsn()
    completed = _seed_legacy_candidate(
        dsn, status="Completed", stage="Ready to Join", level2_status="APPROVED"
    )
    pending = _seed_legacy_candidate(
        dsn, status="In Progress", stage="Approval Workflow", level2_status="PENDING"
    )
    try:
        _run_migration(dsn, MIGRATION_004)

        with connect(dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "select level, level_name, owner_role, rule_reason, status "
                "from approvals where candidate_id = %s order by level",
                (completed,),
            )
            rows = cur.fetchall()
            assert [
                (r["level"], r["level_name"], r["owner_role"], r["status"]) for r in rows
            ] == [
                (1, "Hiring Manager", "hiring_manager", "APPROVED"),
                (2, "Business Head", "business_head", "APPROVED"),
                (3, "Vice President", "vice_president", "PENDING"),
            ]
            assert all(
                r["rule_reason"] == f"Default approval matrix - level {r['level']}"
                for r in rows
            )

            cur.execute(
                "select status, stage from candidates where id = %s", (completed,)
            )
            state = cur.fetchone()
            assert state["status"] == "In Progress"
            assert state["stage"] == "Approval Workflow"

            cur.execute(
                "select level, level_name, owner_role, status "
                "from approvals where candidate_id = %s order by level",
                (pending,),
            )
            pending_rows = cur.fetchall()
            assert [
                (r["level"], r["level_name"], r["owner_role"], r["status"])
                for r in pending_rows
            ] == [
                (1, "Hiring Manager", "hiring_manager", "APPROVED"),
                (2, "Business Head", "business_head", "PENDING"),
            ]

        # Re-running the migration must not duplicate the level-3 vote or alter state.
        _run_migration(dsn, MIGRATION_004)
        with connect(dsn) as conn, conn.cursor() as cur:
            cur.execute(
                "select level, level_name, owner_role, status "
                "from approvals where candidate_id = %s order by level",
                (completed,),
            )
            rows_again = cur.fetchall()
            assert [
                (r["level"], r["level_name"], r["owner_role"], r["status"])
                for r in rows_again
            ] == [
                (1, "Hiring Manager", "hiring_manager", "APPROVED"),
                (2, "Business Head", "business_head", "APPROVED"),
                (3, "Vice President", "vice_president", "PENDING"),
            ]
            cur.execute(
                "select status, stage from candidates where id = %s", (completed,)
            )
            state_again = cur.fetchone()
            assert state_again["status"] == "In Progress"
            assert state_again["stage"] == "Approval Workflow"
    finally:
        _delete_candidates(dsn, [completed, pending])


def test_approval_matrix_config_migration_aligns_seeded_levels_and_is_idempotent():
    dsn = _dsn()
    _run_migration(dsn, MIGRATION_006)
    _run_migration(dsn, MIGRATION_006)

    with connect(dsn) as conn, conn.cursor() as cur:
        cur.execute(
            "select payload from configs "
            "where scope = 'default' and version = 1 and status = 'PUBLISHED'"
        )
        row = cur.fetchone()
        assert row is not None
        payload = row["payload"]
        if isinstance(payload, str):
            payload = json.loads(payload)
        levels = payload["approval_matrix"]["default_levels"]
        assert [item["name"] for item in levels] == [
            "Hiring Manager",
            "Business Head",
            "Vice President",
        ]
        assert [item["owner_role"] for item in levels] == [
            "hiring_manager",
            "business_head",
            "vice_president",
        ]
