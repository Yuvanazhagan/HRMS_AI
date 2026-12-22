"""Welcome email template tests."""

from src.domain.welcome import build_welcome_email, portal_login_url

CANDIDATE = {
    "id": "TS-ABCD2345",
    "name": "Priya Raghavan",
    "email": "priya@example.com",
}


def test_portal_login_url_normalises_slashes():
    assert portal_login_url("http://localhost:3000/") == "http://localhost:3000/candidate/login"
    assert portal_login_url("https://portal.example.com") == "https://portal.example.com/candidate/login"


def test_welcome_email_contains_id_name_and_link():
    subject, body = build_welcome_email(CANDIDATE, "http://localhost:3000")
    assert "TS-ABCD2345" in subject
    assert "Hi Priya," in body
    assert "TS-ABCD2345" in body
    assert "http://localhost:3000/candidate/login" in body
    assert "Upload the required documents." in body


def test_welcome_email_minimal_candidate():
    subject, body = build_welcome_email({"id": "TS-X", "name": "", "email": "a@b.co"}, "https://x.test/")
    assert "TS-X" in subject
    assert "Hi Candidate," in body
    assert "https://x.test/candidate/login" in body
