"""SMTP email sender.

Works unchanged with:
- local Mailpit (SMTP_HOST=localhost, SMTP_PORT=1025, no user/TLS)
- a real SMTP relay such as Gmail or SendGrid (set SMTP_HOST/PORT/USER/PASSWORD/TLS or SSL)
"""

from __future__ import annotations

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import make_msgid


class SmtpEmailSender:
    def __init__(
        self,
        *,
        host: str,
        port: int,
        username: str = "",
        password: str = "",
        sender: str = "preboarding@local.test",
        use_tls: bool = False,
        use_ssl: bool = False,
    ):
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.sender = sender
        self.use_tls = use_tls
        self.use_ssl = use_ssl

    def send(self, *, to: str, subject: str, body: str) -> str:
        """Send a plain-text email and return its Message-ID."""
        msg = EmailMessage()
        msg["From"] = self.sender
        msg["To"] = to
        msg["Subject"] = subject
        msg["Message-ID"] = make_msgid(domain="preboarding.local")
        msg.set_content(body)

        if self.use_ssl:
            client = smtplib.SMTP_SSL(
                self.host, self.port, timeout=15, context=ssl.create_default_context()
            )
        else:
            client = smtplib.SMTP(self.host, self.port, timeout=15)
        try:
            client.ehlo()
            if not self.use_ssl and self.use_tls:
                client.starttls(context=ssl.create_default_context())
                client.ehlo()
            if self.username:
                client.login(self.username, self.password)
            client.send_message(msg)
        finally:
            try:
                client.quit()
            except Exception:  # noqa: BLE001 - best-effort close
                pass
        return str(msg["Message-ID"])
