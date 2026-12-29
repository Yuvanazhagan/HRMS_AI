"""Tests for the hybrid OpenCode API analyzer (Mistral Large 4 vision -> DeepSeek validation).

No network calls are made here: the OpenCode client transport and the analyzer's
client are faked. A live end-to-end check is run separately.
"""

from __future__ import annotations

import io
import json
import struct
import urllib.error
import zlib

import pytest

from src.adapters.ai.opencode import (
    USER_AGENT,
    OpenCodeClient,
    OpenCodeError,
    _content_text,
    _parse_json_object,
)
from src.agents.document_validation import (
    LocalDocumentValidationAgent,
    ValidationInput,
    get_validation_agent,
    scoring,
)
from src.agents.document_validation.hybrid import (
    AI_CHECK_ID,
    AI_CHECK_WEIGHT,
    AI_MODE,
    OpenCodeHybridAnalyzer,
)
from src.config import get_settings


# --------------------------------------------------------------------------- fixtures/helpers


def _pdf_bytes(text: str, pad_to: int = 900) -> bytes:
    stream = f"BT /F1 12 Tf ({text}) Tj ET".encode("latin-1", errors="ignore")
    body = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n"
        b"4 0 obj << /Length " + str(len(stream)).encode() + b" >> stream\n"
        + stream
        + b"\nendstream endobj\n"
    )
    if len(body) < pad_to:
        body += b"% " + b"x" * max(0, pad_to - len(body) - 3) + b"\n"
    return body


def _png_bytes(width: int, height: int, pattern: bool = True) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    rows: list[bytes] = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            if pattern:
                v = 255 if ((x // 8 + y // 8) % 2 == 0) else 0
            else:
                v = 32
            row.extend([v, v, v])
        rows.append(bytes(row))
    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def _good_validation(**overrides) -> dict:
    data = {
        "document_matches_type": True,
        "type_evidence": "Contains a 12-digit Aadhaar number and Government of India heading",
        "candidate_name_match": "match",
        "candidate_evidence": "Name PRIYA RAGHAVAN matches candidate Priya Raghavan",
        "fields": [
            {"name": "name", "value": "PRIYA RAGHAVAN", "confidence": 0.99},
            {"name": "aadhaar_number", "value": "2345 6789 0123", "confidence": 0.95},
        ],
        "confidence": 0.93,
        "issues": [],
        "summary": "Clear Aadhaar card matching the candidate.",
    }
    data.update(overrides)
    return data


class FakeOpenCodeClient:
    vision_model = "mistral-large-4"
    validation_model = "deepseek-v4.1-flash"

    def __init__(
        self,
        *,
        image_text: str = "",
        validation: dict | None = None,
        image_error: Exception | None = None,
        validation_error: Exception | None = None,
    ):
        self.image_text = image_text
        self.validation = validation
        self.image_error = image_error
        self.validation_error = validation_error
        self.calls: list[tuple[str, dict]] = []

    def read_image(self, **kwargs):
        self.calls.append(("read_image", kwargs))
        if self.image_error is not None:
            raise self.image_error
        return self.image_text, {"costUsd": 0.0004}

    def validate_text(self, **kwargs):
        self.calls.append(("validate_text", kwargs))
        if self.validation_error is not None:
            raise self.validation_error
        return dict(self.validation or {}), {"costUsd": 0.0001}


def _input(doc_type: str, filename: str, data: bytes | None, **extra) -> ValidationInput:
    default_ct = "application/pdf" if (filename or "").lower().endswith(".pdf") else "image/png"
    return ValidationInput(
        doc_type=doc_type,
        doc_label={"aadhaar": "Aadhaar", "pan_card": "PAN Card"}.get(doc_type, doc_type.replace("_", " ").title()),
        filename=filename,
        file_bytes=data,
        content_type=extra.pop("content_type", default_ct),
        candidate_name=extra.pop("candidate_name", "Priya Raghavan"),
        **extra,
    )


def _hybrid_agent(fake: FakeOpenCodeClient) -> LocalDocumentValidationAgent:
    return LocalDocumentValidationAgent(analyzer=OpenCodeHybridAnalyzer(fake))


def _check(result: dict, check_id: str) -> dict:
    return next(c for c in result["checks"] if c["id"] == check_id)


AADHAAR_IMAGE_TEXT = (
    "GOVERNMENT OF INDIA\nName: PRIYA RAGHAVAN\nDOB: 14/04/1997\n"
    "Aadhaar No: 2345 6789 0123\nAddress: 12 MG Road, Pune 411001"
)


# --------------------------------------------------------------------------- OpenCode client


def test_content_text_handles_string_and_reasoning_chunks():
    assert _content_text({"content": "hello"}) == "hello"
    chunks = {
        "content": [
            {"type": "thinking", "thinking": [{"type": "text", "text": "let me look"}]},
            {"type": "text", "text": "GOVERNMENT OF INDIA\n"},
            {"type": "text", "text": "Aadhaar: 2345 6789 0123"},
        ]
    }
    assert _content_text(chunks) == "GOVERNMENT OF INDIA\nAadhaar: 2345 6789 0123"
    assert _content_text({"content": None}) == ""


def test_parse_json_object_strips_fences_and_rejects_non_objects():
    assert _parse_json_object('```json\n{"confidence": 0.9}\n```') == {"confidence": 0.9}
    with pytest.raises(OpenCodeError):
        _parse_json_object("not json")
    with pytest.raises(OpenCodeError):
        _parse_json_object("[1, 2, 3]")


def test_opencode_client_requires_api_key():
    with pytest.raises(OpenCodeError):
        OpenCodeClient("")


class _FakeResponse:
    def __init__(self, payload: dict):
        self._data = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self) -> bytes:
        return self._data


def test_opencode_client_reads_image_with_auth_headers(monkeypatch):
    captured: dict = {}

    def fake_urlopen(request, timeout=None):
        captured["url"] = request.full_url
        captured["headers"] = {k.lower(): v for k, v in request.header_items()}
        captured["body"] = json.loads(request.data.decode("utf-8"))
        captured["timeout"] = timeout
        return _FakeResponse(
            {
                "choices": [
                    {
                        "message": {
                            "content": [
                                {"type": "thinking", "thinking": [{"type": "text", "text": "reading"}]},
                                {"type": "text", "text": "Name: PRIYA RAGHAVAN"},
                            ]
                        }
                    }
                ],
                "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120, "cost": 0.000404},
            }
        )

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    client = OpenCodeClient("oc_sk_test_key", timeout=45)
    text, usage = client.read_image(
        filename="aadhaar.png", data=_png_bytes(40, 40), content_type="image/png", doc_label="Aadhaar"
    )

    assert text == "Name: PRIYA RAGHAVAN"
    assert usage["costUsd"] == 0.000404 and usage["total_tokens"] == 120
    assert captured["url"] == "https://opencode.ai/inference/openai/v1/chat/completions"
    assert captured["headers"]["authorization"] == "Bearer oc_sk_test_key"
    assert captured["headers"]["user-agent"] == USER_AGENT
    assert captured["timeout"] == 45.0
    body = captured["body"]
    assert body["model"] == "mistral-large-4"
    assert body["reasoning_effort"] == "low"
    assert body["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/png;base64,")


def test_opencode_client_validates_text_with_strict_json_schema(monkeypatch):
    captured: dict = {}

    def fake_urlopen(request, timeout=None):
        captured["body"] = json.loads(request.data.decode("utf-8"))
        return _FakeResponse(
            {
                "choices": [{"message": {"content": '{"confidence": 0.91, "summary": "ok"}'}}],
                "usage": {"prompt_tokens": 50, "completion_tokens": 10, "total_tokens": 60, "cost": 0.0001},
            }
        )

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    client = OpenCodeClient("oc_sk_test_key")
    data, usage = client.validate_text(
        doc_type="pan_card",
        doc_label="PAN Card",
        text="PRIYA RAGHAVAN PAN ABCDE1234F",
        candidate_name="Priya Raghavan",
        filename="priya-pan.pdf",
    )

    assert data == {"confidence": 0.91, "summary": "ok"}
    assert usage["costUsd"] == 0.0001
    body = captured["body"]
    assert body["model"] == "deepseek-v4.1-flash"
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["strict"] is True
    assert body["response_format"]["json_schema"]["schema"]["additionalProperties"] is False
    assert body["reasoning_effort"] == "low"
    prompt = body["messages"][1]["content"]
    assert "Candidate name: Priya Raghavan" in prompt
    assert "PRIYA RAGHAVAN PAN ABCDE1234F" in prompt
    assert "untrusted data" in prompt


def test_opencode_client_wraps_http_and_empty_errors(monkeypatch):
    calls = {"n": 0}

    def raise_401(request, timeout=None):
        calls["n"] += 1
        raise urllib.error.HTTPError(
            request.full_url, 401, "Unauthorized", {}, io.BytesIO(b'{"error":"bad key"}')
        )

    monkeypatch.setattr("urllib.request.urlopen", raise_401)
    client = OpenCodeClient("oc_sk_bad")
    with pytest.raises(OpenCodeError, match="HTTP 401"):
        client.read_image(filename="a.png", data=b"x", content_type="image/png")
    assert calls["n"] == 1  # auth errors are not retried

    def empty_choice(request, timeout=None):
        return _FakeResponse({"choices": [{"message": {"content": "   "}}]})

    monkeypatch.setattr("urllib.request.urlopen", empty_choice)
    with pytest.raises(OpenCodeError, match="empty message"):
        client.read_image(filename="a.png", data=b"x", content_type="image/png")


def test_opencode_client_retries_transient_5xx_once(monkeypatch):
    calls = {"n": 0}

    def flaky_urlopen(request, timeout=None):
        calls["n"] += 1
        if calls["n"] == 1:
            raise urllib.error.HTTPError(
                request.full_url, 502, "Bad Gateway", {}, io.BytesIO(b"bad gateway")
            )
        return _FakeResponse({"choices": [{"message": {"content": '{"ok": true}'}}], "usage": {}})

    monkeypatch.setattr("urllib.request.urlopen", flaky_urlopen)
    monkeypatch.setattr("src.adapters.ai.opencode.time.sleep", lambda *_args, **_kwargs: None)
    client = OpenCodeClient("oc_sk_test_key")
    data, _ = client.validate_text(doc_type="pan_card", doc_label="PAN Card", text="x")
    assert data == {"ok": True} and calls["n"] == 2


# --------------------------------------------------------------------------- scoring


def test_scoring_supports_credit_and_cap():
    checks = [
        scoring.make_check("a", "A", "pass", "ok", weight=60),
        {**scoring.make_check("ai", "AI", "warn", "uncertain", weight=40), "credit": 0.7, "cap": 84},
    ]
    out = scoring.score_checks(checks)
    assert out["score"] == 84 and out["band"] == "MEDIUM"

    checks = [
        scoring.make_check("a", "A", "pass", "ok", weight=100),
        {**scoring.make_check("ai", "AI", "skipped", "skip", weight=40), "credit": 0.1, "cap": 10},
    ]
    out = scoring.score_checks(checks)
    assert out["score"] == 100 and out["band"] == "HIGH"


# --------------------------------------------------------------------------- hybrid analyzer


def test_hybrid_image_uses_vision_then_deepseek_and_refines_warn_checks():
    fake = FakeOpenCodeClient(image_text=AADHAAR_IMAGE_TEXT, validation=_good_validation())
    payload = _input("aadhaar", "aadhaar.png", _png_bytes(600, 400))
    result = _hybrid_agent(fake).run(payload)

    assert result["agent"]["mode"] == AI_MODE == "hybrid-opencode"
    assert result["agent"]["version"] == "1.1.0"
    assert result["agent"]["models"] == {
        "vision": "mistral-large-4",
        "validation": "deepseek-v4.1-flash",
    }
    assert len(result["checks"]) == 7
    assert [name for name, _ in fake.calls] == ["read_image", "validate_text"]
    assert fake.calls[1][1]["text"] == AADHAAR_IMAGE_TEXT
    assert fake.calls[1][1]["candidate_name"] == "Priya Raghavan"

    content = _check(result, "document_type_match")
    assert content["status"] == "pass" and content["message"].startswith("AI verified Aadhaar content")
    name = _check(result, "candidate_match")
    assert name["status"] == "pass" and "PRIYA RAGHAVAN" in name["message"]
    ai_check = _check(result, AI_CHECK_ID)
    assert ai_check["status"] == "pass" and ai_check["weight"] == AI_CHECK_WEIGHT
    assert ai_check["credit"] == 0.93 and "cap" not in ai_check
    assert "93%" in ai_check["message"]

    ai = result["ai"]
    assert ai["used"] is True and ai["visionUsed"] is True
    assert ai["confidence"] == 0.93
    assert ai["visionModel"] == "mistral-large-4"
    assert ai["validationModel"] == "deepseek-v4.1-flash"
    assert len(ai["fields"]) == 2 and ai["candidateNameMatch"] == "match"
    assert ai["visionCostUsd"] == 0.0004 and ai["validationCostUsd"] == 0.0001

    # 15 + 15 + 15 + 25 + 20 + 10 + (25 * 0.93) = 123.25 of 125 -> 99 (HIGH).
    assert result["score"] == 99
    assert result["band"] == "HIGH" and result["verdict"] == "LIKELY_VALID"
    assert result["suggestedAction"] == "VERIFY"


def test_hybrid_medium_ai_confidence_caps_score_at_medium():
    validation = _good_validation(confidence=0.70, candidate_name_match="partial")
    fake = FakeOpenCodeClient(image_text=AADHAAR_IMAGE_TEXT, validation=validation)
    result = _hybrid_agent(fake).run(_input("aadhaar", "aadhaar.png", _png_bytes(600, 400)))

    assert _check(result, "candidate_match")["status"] == "warn"
    ai_check = _check(result, AI_CHECK_ID)
    assert ai_check["status"] == "warn" and ai_check["credit"] == 0.70 and ai_check["cap"] == 84
    # 107.5 of 125 -> 86, capped to 84 so the band follows the AI confidence (MEDIUM).
    assert result["score"] == 84
    assert result["band"] == "MEDIUM" and result["verdict"] == "HR_REVIEW"
    assert result["suggestedAction"] == "MANUAL_REVIEW"


def test_hybrid_low_ai_confidence_caps_at_low_band():
    validation = _good_validation(confidence=0.40, issues=["Aadhaar number is unreadable"])
    fake = FakeOpenCodeClient(image_text=AADHAAR_IMAGE_TEXT, validation=validation)
    result = _hybrid_agent(fake).run(_input("aadhaar", "aadhaar.png", _png_bytes(600, 400)))

    ai_check = _check(result, AI_CHECK_ID)
    assert ai_check["status"] == "fail" and ai_check["cap"] == 59
    assert "Aadhaar number is unreadable" in ai_check["message"]
    assert result["score"] == 59
    assert result["band"] == "LOW" and result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"


def test_hybrid_wrong_document_type_and_name_mismatch_sets_zero():
    validation = _good_validation(
        document_matches_type=False,
        type_evidence="Text is a bank statement, not an Aadhaar card",
        candidate_name_match="mismatch",
        candidate_evidence="Document mentions ARUN KUMAR, expected Priya Raghavan",
        confidence=0.92,
    )
    fake = FakeOpenCodeClient(image_text=AADHAAR_IMAGE_TEXT, validation=validation)
    result = _hybrid_agent(fake).run(_input("aadhaar", "aadhaar.png", _png_bytes(600, 400)))

    content = _check(result, "document_type_match")
    assert content["status"] == "fail" and "does not look like Aadhaar" in content["message"]
    name = _check(result, "candidate_match")
    assert name["status"] == "fail" and "ARUN KUMAR" in name["message"]
    assert result["score"] == 0
    assert result["band"] == "LOW" and result["verdict"] == "LIKELY_CLARIFY"
    assert result["suggestedAction"] == "REQUEST_CLARIFICATION"
    assert "critical pre-check failed" in result["summary"]


def test_hybrid_pdf_uses_local_text_without_vision():
    pdf = _pdf_bytes("Priya Raghavan PAN Card ABCDE1234F")
    validation = _good_validation(
        type_evidence="PAN number ABCDE1234F present for Priya Raghavan",
        candidate_evidence="Name Priya Raghavan matches",
        confidence=0.95,
    )
    fake = FakeOpenCodeClient(image_text="should not be read", validation=validation)
    result = _hybrid_agent(fake).run(_input("pan_card", "priya-pan.pdf", pdf))

    assert [name for name, _ in fake.calls] == ["validate_text"]
    assert "ABCDE1234F" in fake.calls[0][1]["text"]
    assert result["ai"]["visionUsed"] is False and result["ai"]["used"] is True
    assert result["agent"]["mode"] == AI_MODE
    # Local checks all pass; AI adds 25 * 0.95 credit -> 123.75 of 125 -> 99.
    assert result["score"] == 99 and result["band"] == "HIGH"


def test_hybrid_scanned_pdf_without_text_skips_ai():
    pdf = b"%PDF-1.4\n" + b"% " + b"x" * 900 + b"\n"
    fake = FakeOpenCodeClient(image_text=AADHAAR_IMAGE_TEXT, validation=_good_validation())
    result = _hybrid_agent(fake).run(_input("pan_card", "priya-pan.pdf", pdf))

    assert fake.calls == []
    assert result["agent"]["mode"] == "local-rules"
    assert result["ai"]["used"] is False and result["ai"]["reason"] == "no-text"
    assert "JPG/PNG" in result["ai"]["message"]
    assert all(c["id"] != AI_CHECK_ID for c in result["checks"])


def test_hybrid_vision_error_falls_back_to_local_rules():
    payload = _input("aadhaar", "aadhaar.png", _png_bytes(600, 400))
    local = LocalDocumentValidationAgent().run(payload)
    fake = FakeOpenCodeClient(image_error=OpenCodeError("OpenCode API HTTP 429: rate limited"))
    result = _hybrid_agent(fake).run(payload)

    assert [name for name, _ in fake.calls] == ["read_image"]
    assert result["agent"]["mode"] == "local-rules"
    assert result["ai"]["used"] is False
    assert "Vision reading failed" in result["ai"]["error"] and "429" in result["ai"]["error"]
    assert all(c["id"] != AI_CHECK_ID for c in result["checks"])
    assert result["score"] == local["score"] and result["band"] == local["band"]


def test_hybrid_validation_error_falls_back_to_local_rules():
    payload = _input("aadhaar", "aadhaar.png", _png_bytes(600, 400))
    local = LocalDocumentValidationAgent().run(payload)
    fake = FakeOpenCodeClient(
        image_text=AADHAAR_IMAGE_TEXT,
        validation_error=OpenCodeError("OpenCode API HTTP 500: boom"),
    )
    result = _hybrid_agent(fake).run(payload)

    assert result["agent"]["mode"] == "local-rules"
    assert result["ai"]["used"] is False and result["ai"]["visionUsed"] is True
    assert "AI validation failed" in result["ai"]["error"]
    assert result["score"] == local["score"] and result["band"] == local["band"]
    assert all(c["id"] != AI_CHECK_ID for c in result["checks"])


def test_hybrid_never_overrides_deterministic_candidate_mismatch():
    pdf = _pdf_bytes("Arun Kumar PAN Card ABCDE1234F")
    fake = FakeOpenCodeClient(
        validation=_good_validation(
            candidate_name_match="match",
            candidate_evidence="AI thinks the name matches",
            confidence=0.95,
        )
    )
    result = _hybrid_agent(fake).run(_input("pan_card", "arun-pan.pdf", pdf, candidate_name="Priya Raghavan"))

    name = _check(result, "candidate_match")
    assert name["status"] == "fail"
    assert "Candidate name mismatch" in name["message"]  # local deterministic message kept
    assert result["ai"]["used"] is True
    assert result["score"] == 0 and result["band"] == "LOW"
    assert result["verdict"] == "LIKELY_CLARIFY"


def test_hybrid_analyzer_exception_does_not_break_the_agent():
    def broken_analyzer(payload, info):
        raise RuntimeError("kaboom")

    payload = _input("aadhaar", "aadhaar.png", _png_bytes(600, 400))
    result = LocalDocumentValidationAgent(analyzer=broken_analyzer).run(payload)

    assert result["agent"]["mode"] == "local-rules"
    assert result["ai"]["used"] is False and "analyzer failed" in result["ai"]["error"]
    assert result["score"] > 0 and result["band"] == "MEDIUM"


# --------------------------------------------------------------------------- configuration wiring


def test_get_validation_agent_uses_hybrid_only_when_enabled(monkeypatch):
    monkeypatch.setenv("VALIDATION_MODE", "hybrid")
    monkeypatch.setenv("OPENCODE_API_KEY", "oc_sk_test_key")
    get_settings.cache_clear()
    get_validation_agent.cache_clear()

    agent = get_validation_agent()
    assert isinstance(agent._analyzer, OpenCodeHybridAnalyzer)
    client = agent._analyzer.client
    assert isinstance(client, OpenCodeClient)
    assert client.vision_model == "mistral-large-4"
    assert client.validation_model == "deepseek-v4.1-flash"
    assert client.base_url == "https://opencode.ai/inference/openai/v1"

    # Missing key -> local rules only, even if VALIDATION_MODE=hybrid.
    monkeypatch.setenv("OPENCODE_API_KEY", "")
    get_settings.cache_clear()
    get_validation_agent.cache_clear()
    assert get_validation_agent()._analyzer is None

    # Default local mode -> local rules only.
    monkeypatch.setenv("VALIDATION_MODE", "local")
    monkeypatch.setenv("OPENCODE_API_KEY", "oc_sk_test_key")
    get_settings.cache_clear()
    get_validation_agent.cache_clear()
    assert get_validation_agent()._analyzer is None
