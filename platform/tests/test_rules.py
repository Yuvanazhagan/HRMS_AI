from datetime import date

from src.domain import rules

GOOD_TEXT = 300
GOOD_CONF = 0.95


# ---------------------------------------------------------------- field level
def test_uan_valid():
    assert rules.validate_uan("101234567890").ok


def test_uan_with_spaces_normalised():
    assert rules.validate_uan("1012 3456 7890").ok


def test_uan_invalid():
    r = rules.validate_uan("12345")
    assert not r.ok and r.code == "UAN_FORMAT"


def test_pf_valid():
    assert rules.validate_pf("TN/MAS/12345/000/0001234").ok


def test_pf_invalid():
    assert not rules.validate_pf("12345").ok


def test_pan_valid_lowercase_normalised():
    assert rules.validate_pan("ffqpd2288b").ok


def test_pan_invalid():
    assert not rules.validate_pan("ABCD1234F").ok


def test_doj_future_ok():
    assert rules.validate_doj("05-01-2027", today=date(2026, 12, 14)).ok


def test_doj_past_rejected():
    r = rules.validate_doj("01-01-2020", today=date(2026, 12, 14))
    assert not r.ok and r.code == "DOJ_PAST"


# ---------------------------------------------------------------- profiles
def test_alias_maps_model_label():
    assert rules.profile_for("pan_card").key == "pan"
    assert rules.profile_for("Education Certificate").key == "education"
    assert rules.profile_for("nonsense").key == "other"


def test_pan_card_is_not_failed_for_missing_uan():
    """The whole point: a PAN card must not be judged against offer-letter fields."""
    results = rules.validate_document(
        "pan_card",
        {"pan": "FFQPD2288B", "candidate_name": "SOHRAAB DANISH"},
        text_chars=GOOD_TEXT,
        mean_confidence=GOOD_CONF,
    )
    codes = {r.code for r in results if not r.ok}
    assert codes == set(), f"unexpected failures: {codes}"
    assert not any("UAN" in c or "PF_" in c for c in codes)


def test_pan_bad_format_fails():
    results = rules.validate_document(
        "pan", {"pan": "ABC123", "candidate_name": "X"}, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF
    )
    assert "PAN_FORMAT" in {r.code for r in results if not r.ok}


def test_aadhaar_single_side_fails():
    values = {"candidate_name": "X", "dob": "14/04/1997", "gender": "female", "address": "Pune"}
    results = rules.validate_document(
        "aadhaar", values, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF, attachments=1
    )
    assert "AADHAAR_BOTH_SIDES" in {r.code for r in results if not r.ok}


def test_aadhaar_both_sides_passes():
    values = {"candidate_name": "X", "dob": "14/04/1997", "gender": "female", "address": "Pune"}
    results = rules.validate_document(
        "aadhaar", values, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF, attachments=2
    )
    assert {r.code for r in results if not r.ok} == set()


def test_aadhaar_bad_gender_fails():
    values = {"candidate_name": "X", "dob": "14/04/1997", "gender": "unknown-ish", "address": "Pune"}
    results = rules.validate_document(
        "aadhaar", values, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF, attachments=2
    )
    assert "GENDER_VALUE" in {r.code for r in results if not r.ok}


def test_resume_accepts_email_as_contact():
    results = rules.validate_document(
        "resume",
        {"email": "candidate@example.com", "experience": "6 years"},
        text_chars=GOOD_TEXT,
        mean_confidence=GOOD_CONF,
    )
    assert {r.code for r in results if not r.ok} == set()


def test_resume_flags_bad_contact():
    results = rules.validate_document(
        "resume", {"contact": "call-me", "experience": "6 years"}, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF
    )
    assert "CONTACT_FORMAT" in {r.code for r in results if not r.ok}


def test_resume_missing_experience():
    results = rules.validate_document(
        "resume", {"email": "a@b.com"}, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF
    )
    assert "MISSING_EXPERIENCE" in {r.code for r in results if not r.ok}


def test_experience_letter_date_order_ok():
    values = {
        "company_name": "Acme",
        "employee_name": "X",
        "joining_date": "01/01/2020",
        "relieving_date": "01/06/2022",
    }
    results = rules.validate_document(
        "experience_letter", values, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF
    )
    assert {r.code for r in results if not r.ok} == set()


def test_experience_letter_reversed_dates_fail():
    values = {
        "company_name": "Acme",
        "employee_name": "X",
        "joining_date": "01/06/2022",
        "relieving_date": "01/01/2020",
    }
    results = rules.validate_document(
        "experience_letter", values, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF
    )
    assert "DATES_ORDER" in {r.code for r in results if not r.ok}


def test_education_needs_only_legibility():
    results = rules.validate_document("education", {}, text_chars=GOOD_TEXT, mean_confidence=GOOD_CONF)
    assert {r.code for r in results if not r.ok} == set()


def test_unreadable_document_fails():
    results = rules.validate_document("pan", {"pan": "FFQPD2288B", "candidate_name": "X"}, text_chars=5)
    assert "READABLE" in {r.code for r in results if not r.ok}


def test_duplicate_detection():
    results = rules.validate_document(
        "pan",
        {"pan": "FFQPD2288B", "candidate_name": "X"},
        text_chars=GOOD_TEXT,
        doc_hash="abc",
        seen_hashes=("abc",),
    )
    assert "DUPLICATE" in {r.code for r in results if not r.ok}


def test_offer_letter_still_checked_for_uan_pf():
    results = rules.validate_document(
        "offer_letter",
        {"candidate_name": "X", "pan": "ABCDE1234F", "doj": "05-01-2027"},
        text_chars=GOOD_TEXT,
        mean_confidence=GOOD_CONF,
    )
    failed = {r.code for r in results if not r.ok}
    assert "UAN_MISSING" in failed and "PF_MISSING" in failed


def test_summarize():
    results = rules.validate_document("pan", {"pan": "BAD", "candidate_name": "X"}, text_chars=GOOD_TEXT)
    s = rules.summarize(results)
    assert s["needs_review"] is True
    assert "PAN_FORMAT" in s["failed_codes"]
