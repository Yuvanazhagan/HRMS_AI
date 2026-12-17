from src.domain.merge import merge_extractions
from src.domain.models import ExtractedField, ExtractionResult, Provenance


def field(name, value, conf, doc="d1"):
    return ExtractedField(name=name, value=value, confidence=conf, provenance=Provenance(doc, "m"))


def result(doc_id, filename, fields, doc_type="aadhaar", chars=100):
    return ExtractionResult(doc_id=doc_id, filename=filename, document_type=doc_type, fields=fields, text_chars=chars)


def test_merge_combines_front_and_back():
    front = result("d1", "front.png", [field("candidate_name", "Priya", 0.9, "d1"), field("dob", "14/04/1997", 0.95, "d1")])
    back = result("d2", "back.png", [field("address", "Pune", 0.9, "d2")])

    merged = merge_extractions([front, back])

    assert {f.name for f in merged.fields} == {"candidate_name", "dob", "address"}
    assert merged.attachments == 2
    assert merged.source_docs == ["d1", "d2"]
    assert merged.text_chars == 200
    assert merged.filename == "front.png + back.png"


def test_merge_prefers_higher_confidence():
    a = result("d1", "a.png", [field("candidate_name", "Priya R", 0.60)])
    b = result("d2", "b.png", [field("candidate_name", "Priya Raghavan", 0.94)])
    merged = merge_extractions([a, b])
    assert merged.field("candidate_name").value == "Priya Raghavan"


def test_merge_prefers_value_over_null():
    a = result("d1", "a.png", [field("pan", None, 0.99)])
    b = result("d2", "b.png", [field("pan", "ABCDE1234F", 0.30)])
    merged = merge_extractions([a, b])
    assert merged.field("pan").value == "ABCDE1234F"


def test_merge_ignores_other_document_type():
    a = result("d1", "a.png", [], doc_type="other")
    b = result("d2", "b.png", [], doc_type="aadhaar")
    assert merge_extractions([a, b]).document_type == "aadhaar"


def test_merge_single_file_sets_attachments():
    one = result("d1", "a.png", [field("pan", "ABCDE1234F", 0.9)], doc_type="pan")
    merged = merge_extractions([one])
    assert merged.attachments == 1
    assert merged.source_docs == ["d1"]


def test_merge_rejects_empty():
    try:
        merge_extractions([])
    except ValueError:
        return
    raise AssertionError("expected ValueError")
