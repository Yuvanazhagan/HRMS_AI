"""PostgreSQL repository integration tests (skipped when the database is not ready)."""

from __future__ import annotations

import uuid

import pytest

from src.adapters.candidates_repo import PostgresCandidateRepository
from src.config import get_settings
from src.db import connect


def _repo() -> PostgresCandidateRepository:
    dsn = get_settings().pg_dsn
    if not dsn:
        pytest.skip("PG_DSN not configured")
    try:
        return PostgresCandidateRepository(dsn)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not ready: {exc}")


def _payload() -> dict:
    return {
        "name": "PG Test Candidate",
        "mobile": "9876500001",
        "email": f"pg-test-{uuid.uuid4().hex[:6]}@example.com",
        "client": "Client A",
        "hiringType": "Client",
        "position": "QA Analyst",
        "location": "Hyderabad",
        "experienceLevel": "experienced",
        "joiningDate": "2027-01-18",
        "urgentRequirement": True,
    }


def test_create_get_list_and_stats():
    repo = _repo()
    created = repo.create(_payload())
    cid = created["id"]
    try:
        assert cid.startswith("TS-") and len(cid) == 11
        assert created["stage"] == "Candidate Created"
        assert created["status"] == "Draft"
        assert created["hiringType"] == "Client"
        assert created["location"] == "Hyderabad"
        assert created["experienceLevel"] == "experienced"
        assert created["joiningDate"] == "2027-01-18"
        assert created["urgentRequirement"] is True
        assert created["personalInfo"] is None

        assert repo.get(cid.lower())["id"] == cid
        assert repo.get("TS-NOPE") is None
        assert repo.list()[0]["id"] == cid

        stats = repo.stats()
        assert stats["total"] >= 1 and stats["draft"] >= 1
        assert isinstance(stats["byStage"], dict)
    finally:
        with connect(repo.dsn) as conn, conn.cursor() as cur:
            cur.execute("delete from candidates where id = %s", (cid,))
        conn.close()


def test_seed_candidate_exists():
    repo = _repo()
    seed = repo.get("TS-DEMO2345")
    assert seed is not None
    assert seed["name"] == "Priya Raghavan"
