"""Welcome email content for a newly created candidate (pure stdlib)."""

from __future__ import annotations


def portal_login_url(portal_url: str) -> str:
    return portal_url.rstrip("/") + "/candidate/login"


def build_welcome_email(candidate: dict, portal_url: str) -> tuple[str, str]:
    """Return (subject, plain-text body) for the candidate welcome email."""
    candidate_id = str(candidate.get("id") or "").strip()
    name = str(candidate.get("name") or "").strip()
    first_name = name.split()[0] if name else "Candidate"
    login_link = portal_login_url(portal_url)

    subject = f"Welcome to TechStar Preboarding - Your Candidate ID is {candidate_id}"
    body = (
        f"Hi {first_name},\n\n"
        "Welcome to TechStar Preboarding!\n\n"
        f"Your Candidate ID is: {candidate_id}\n\n"
        "Use this ID to log in to the candidate portal:\n"
        f"{login_link}\n\n"
        "Next steps:\n"
        "1. Log in with your Candidate ID.\n"
        "2. Complete your personal details.\n"
        "3. Upload the required documents.\n\n"
        "If you have any questions, reply to this email or contact your recruiter.\n\n"
        "Regards,\n"
        "TechStar Preboarding Team\n"
    )
    return subject, body
