"""SMTP email sender tests using a fake SMTP client (no network)."""

import smtplib

from src.services.email import SmtpEmailSender


class FakeSMTP:
    instances: list["FakeSMTP"] = []

    def __init__(self, host, port, timeout=None, context=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.context = context
        self.ehlo_calls = 0
        self.starttls_called = False
        self.login_args = None
        self.message = None
        self.quit_called = False
        FakeSMTP.instances.append(self)

    def ehlo(self):
        self.ehlo_calls += 1

    def starttls(self, context=None):
        self.starttls_called = True
        self.tls_context = context

    def login(self, user, password):
        self.login_args = (user, password)

    def send_message(self, msg):
        self.message = msg

    def quit(self):
        self.quit_called = True


def _sender(**overrides):
    values = dict(host="localhost", port=1025, sender="preboarding@local.test")
    values.update(overrides)
    return SmtpEmailSender(**values)


def test_local_mailpit_send_plain_no_auth(monkeypatch):
    FakeSMTP.instances = []
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    sender = _sender()
    msg_id = sender.send(to="priya@example.com", subject="Welcome TS-ABCD2345", body="Hello Priya")

    assert FakeSMTP.instances and len(FakeSMTP.instances) == 1
    smtp = FakeSMTP.instances[0]
    assert smtp.host == "localhost" and smtp.port == 1025
    assert smtp.starttls_called is False
    assert smtp.login_args is None
    assert smtp.quit_called is True
    assert smtp.message["From"] == "preboarding@local.test"
    assert smtp.message["To"] == "priya@example.com"
    assert "TS-ABCD2345" in smtp.message["Subject"]
    assert "Hello Priya" in smtp.message.get_content()
    assert msg_id == smtp.message["Message-ID"] and msg_id.startswith("<")


def test_starttls_and_login_for_real_smtp(monkeypatch):
    FakeSMTP.instances = []
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    sender = _sender(
        host="smtp.gmail.com", port=587, username="hr@example.com",
        password="app-password", use_tls=True,
    )
    sender.send(to="priya@example.com", subject="Welcome", body="Hi")

    smtp = FakeSMTP.instances[0]
    assert smtp.host == "smtp.gmail.com" and smtp.port == 587
    assert smtp.starttls_called is True
    assert smtp.ehlo_calls == 2  # before and after STARTTLS
    assert smtp.login_args == ("hr@example.com", "app-password")


def test_ssl_sender_uses_smtp_ssl(monkeypatch):
    FakeSMTP.instances = []
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTP)
    sender = _sender(host="smtp.example.com", port=465, use_ssl=True, username="u", password="p")
    sender.send(to="priya@example.com", subject="Welcome", body="Hi")

    smtp = FakeSMTP.instances[0]
    assert smtp.port == 465
    assert smtp.starttls_called is False
    assert smtp.login_args == ("u", "p")
