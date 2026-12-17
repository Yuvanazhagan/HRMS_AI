"""Local email capture via Mailpit (SMTP :1025, UI :8025).

Nothing leaves the machine. Every message is inspectable at http://localhost:8025
which is exactly what you want when demoing notification flows.
"""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from src.config import Settings


class MailpitNotifier:
    def __init__(self, settings: Settings):
        self.host = settings.smtp_host
        self.port = settings.smtp_port
        self.sender = settings.mail_from

    def send(self, to: str, subject: str, body: str) -> str:
        msg = EmailMessage()
        msg["From"] = self.sender
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)

        with smtplib.SMTP(self.host, self.port, timeout=10) as smtp:
            smtp.send_message(msg)
        return f"mailpit:{to}:{subject}"
