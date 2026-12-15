"""Azure Communication Services email adapter. Blocked until ACS is provisioned
and Communication and Email Service Owner is granted.

Requires a verified ACS Email domain and a connected sender address.
"""

from __future__ import annotations

import time

from src.config import Settings


class AcsEmailNotifier:
    def __init__(self, settings: Settings):
        from azure.communication.email import EmailClient
        from azure.identity import DefaultAzureCredential

        if not settings.acs_endpoint:
            raise RuntimeError("ACS_ENDPOINT is not set")
        self.sender = settings.acs_sender
        if not self.sender:
            raise RuntimeError("ACS_SENDER is not set (verified sender address)")
        self.client = EmailClient(endpoint=settings.acs_endpoint, credential=DefaultAzureCredential())

    def send(self, to: str, subject: str, body: str) -> str:
        message = {
            "senderAddress": self.sender,
            "content": {"subject": subject, "plainText": body},
            "recipients": {"to": [{"address": to}]},
        }
        poller = self.client.begin_send(message)
        result = poller.result()
        for _ in range(30):
            status = self.client.get_send_result(result["id"])
            if status["status"] in ("Succeeded", "Failed", "Canceled"):
                break
            time.sleep(2)
        return result["id"]
