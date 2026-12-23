"""Mock login tests (HR and candidate)."""

from src.services.auth import authenticate


class StubRepo:
    def __init__(self):
        self.items = {"TS-ABCD2345": {"id": "TS-ABCD2345", "name": "Priya Raghavan"}}

    def get(self, candidate_id):
        return self.items.get(str(candidate_id).strip().upper())


def test_hr_login_accepts_any_non_empty_password():
    status, body = authenticate(StubRepo(), role="hr", ident="hr01", password="demo")
    assert status == 200 and body["ok"] is True
    assert body["role"] == "hr" and body["id"] == "hr01"


def test_login_requires_id_and_password():
    status, body = authenticate(StubRepo(), role="hr", ident="", password="")
    assert status == 400 and body["ok"] is False


def test_candidate_login_requires_existing_id():
    repo = StubRepo()
    status, body = authenticate(repo, role="candidate", ident="ts-abcd2345", password="x")
    assert status == 200 and body["ok"] is True
    assert body["id"] == "TS-ABCD2345" and body["name"] == "Priya Raghavan"

    status, body = authenticate(repo, role="candidate", ident="TS-NOPE", password="x")
    assert status == 404 and body["ok"] is False


def test_unknown_role_rejected():
    status, body = authenticate(StubRepo(), role="admin", ident="x", password="y")
    assert status == 400 and body["ok"] is False
