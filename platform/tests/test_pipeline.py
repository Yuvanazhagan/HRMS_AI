"""Pipeline-level tests: duplicate short-circuit and multi-file documents."""

from __future__ import annotations

from types import SimpleNamespace

from src.adapters.index import FileDocumentIndex
from src.services.extraction import run_document_set


class FakeAi:
    s = SimpleNamespace(model_fast="fake-model")

    def __init__(self):
        self.calls = 0

    def read_text(self, filename, data):
        return "x" * 200

    def extract_fields(self, text, filename):
        self.calls += 1
        if "back" in filename:
            return {
                "document_type": "aadhaar_card",
                "fields": [{"name": "address", "value": "Pune 411016", "confidence": 0.9}],
            }
        if "front" in filename:
            return {
                "document_type": "aadhaar_card",
                "fields": [
                    {"name": "candidate_name", "value": "Priya Raghavan", "confidence": 0.95},
                    {"name": "dob", "value": "14/04/1997", "confidence": 0.95},
                    {"name": "gender", "value": "female", "confidence": 0.9},
                ],
            }
        return {
            "document_type": "pan_card",
            "fields": [
                {"name": "pan", "value": "FFQPD2288B", "confidence": 0.99},
                {"name": "candidate_name", "value": "SOHRAAB DANISH", "confidence": 0.98},
            ],
        }


class FakeStore:
    def __init__(self):
        self.puts = []

    def put(self, name, data):
        self.puts.append(name)
        return f"local://{name}"

    def get(self, name):
        return b""


class FakeEvents:
    def __init__(self):
        self.events = []

    def append(self, event_type, payload):
        self.events.append((event_type, payload))

    def types(self):
        return [e[0] for e in self.events]


def test_duplicate_is_detected_without_calling_the_model(tmp_path):
    index = FileDocumentIndex(tmp_path / "idx.json")
    ai, store, events = FakeAi(), FakeStore(), FakeEvents()
    payload = b"same-bytes-for-both-uploads"

    first = run_document_set([("pan.png", payload)], ai=ai, store=store, events=events, index=index)
    assert first["duplicate"]["is_duplicate"] is False
    assert first["needs_review"] is False
    assert ai.calls == 1

    second = run_document_set([("pan.png", payload)], ai=ai, store=store, events=events, index=index)
    assert second["duplicate"]["is_duplicate"] is True
    assert second["extraction"] is None
    assert second["needs_review"] is True
    assert ai.calls == 1, "duplicate must not reach the model"
    assert "document.duplicate" in events.types()


def test_index_persists_across_instances(tmp_path):
    path = tmp_path / "idx.json"
    a = FileDocumentIndex(path)
    a.remember("hash-1", "doc-1", "a.png")

    b = FileDocumentIndex(path)
    assert b.seen("hash-1") == "doc-1"
    assert b.seen("hash-2") is None


def test_two_files_are_merged_into_one_document(tmp_path):
    index = FileDocumentIndex(tmp_path / "idx.json")
    ai, store, events = FakeAi(), FakeStore(), FakeEvents()

    out = run_document_set(
        [("aadhaar_front.png", b"front-bytes"), ("aadhaar_back.png", b"back-bytes")],
        ai=ai,
        store=store,
        events=events,
        index=index,
    )

    assert out["extraction"]["attachments"] == 2
    assert len(out["extraction"]["source_docs"]) == 2

    names = {f["name"] for f in out["extraction"]["fields"]}
    assert names == {"candidate_name", "dob", "gender", "address"}

    codes = {c["code"]: c["ok"] for c in out["validation"]}
    assert codes["AADHAAR_BOTH_SIDES"] is True
    assert out["needs_review"] is False


def test_single_aadhaar_side_fails_both_sides_check(tmp_path):
    ai, store, events = FakeAi(), FakeStore(), FakeEvents()
    out = run_document_set(
        [("aadhaar_front.png", b"front-only")],
        ai=ai,
        store=store,
        events=events,
        index=None,
    )
    codes = {c["code"]: c["ok"] for c in out["validation"]}
    assert codes["AADHAAR_BOTH_SIDES"] is False
    assert out["needs_review"] is True


def test_partial_duplicate_is_skipped_but_rest_processed(tmp_path):
    index = FileDocumentIndex(tmp_path / "idx.json")
    ai, store, events = FakeAi(), FakeStore(), FakeEvents()

    run_document_set([("aadhaar_back.png", b"back-bytes")], ai=ai, store=store, events=events, index=index)

    out = run_document_set(
        [("aadhaar_back.png", b"back-bytes"), ("aadhaar_front.png", b"front-bytes")],
        ai=ai,
        store=store,
        events=events,
        index=index,
    )

    assert out["extraction"]["attachments"] == 1
    assert out["duplicate"]["skipped"] == ["aadhaar_back.png"]
    assert out["duplicate"]["is_duplicate"] is False
