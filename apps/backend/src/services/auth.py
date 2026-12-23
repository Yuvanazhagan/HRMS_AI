"""Mock authentication for local/demo (HR + candidate login).

Any non-empty password is accepted. Candidate login requires an existing TEMP ID.
Replace with Entra ID / Entra External ID before production.
"""

from __future__ import annotations


def authenticate(repo, *, role: str, ident: str, password: str) -> tuple[int, dict]:
    """Return (http_status, body). ``repo`` only needs a ``get(candidate_id)`` method."""
    role = (role or "hr").strip().lower()
    ident = (ident or "").strip()
    password = password or ""

    if not ident or not password:
        return 400, {"ok": False, "error": "ID and password are required."}

    if role == "hr":
        return 200, {"ok": True, "role": "hr", "id": ident, "name": "HR / Recruiter"}

    if role == "candidate":
        candidate = repo.get(ident)
        if not candidate:
            return 404, {"ok": False, "error": "Candidate ID not found. Ask HR for your Candidate ID."}
        return 200, {
            "ok": True,
            "role": "candidate",
            "id": candidate["id"],
            "name": candidate["name"],
            "candidate": candidate,
        }

    return 400, {"ok": False, "error": f"Unknown role: {role}"}
