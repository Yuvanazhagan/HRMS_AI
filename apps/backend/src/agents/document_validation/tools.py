"""Local tool implementations for the document validation agent.

Tools mirror the kind of tools a Foundry agent would call, but run entirely in
this codebase with no external service:

  * inspect_file            — detect file kind/signature, extract text, image quality
  * evaluate_document_type  — document-type specific content markers
  * match_candidate         — candidate name vs filename / extracted text
  * check_duplicate         — identical file hash already submitted for candidate
"""

from __future__ import annotations

import hashlib
import io
import re
import zlib
from typing import Any

MAX_TEXT_CHARS = 12000

ALLOWED_EXTENSIONS: dict[str, tuple[str, str]] = {
    ".pdf": ("pdf", "pdf"),
    ".jpg": ("image", "jpeg"),
    ".jpeg": ("image", "jpeg"),
    ".png": ("image", "png"),
}

ALLOWED_CONTENT_TYPES: dict[str, tuple[str, str]] = {
    "application/pdf": ("pdf", "pdf"),
    "image/jpeg": ("image", "jpeg"),
    "image/jpg": ("image", "jpeg"),
    "image/pjpeg": ("image", "jpeg"),
    "image/png": ("image", "png"),
}

GENERIC_MIME_VALUES = {"", "application/octet-stream", "binary/octet-stream"}

DOC_TYPE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "resume": (
        "experience",
        "education",
        "skills",
        "projects",
        "summary",
        "profile",
        "employment",
        "qualification",
        "work history",
        "certification",
        "technologies",
    ),
    "education": (
        "university",
        "college",
        "institute",
        "degree",
        "bachelor",
        "master",
        "b.tech",
        "b.e",
        "b.sc",
        "b.com",
        "bca",
        "mca",
        "mba",
        "m.sc",
        "diploma",
        "certificate",
        "convocation",
        "cgpa",
        "percentage",
        "graduation",
    ),
    "address_proof": (
        "address",
        "street",
        "road",
        "nagar",
        "colony",
        "apartment",
        "flat",
        "house",
        "city",
        "district",
        "state",
        "pincode",
        "postal",
        "electricity",
        "bill",
        "bank",
        "passbook",
        "statement",
        "gas",
        "connection",
        "rent",
        "lease",
    ),
    "bgv_form": (
        "bgv",
        "background",
        "verification",
        "declaration",
        "consent",
        "authorize",
        "authorise",
        "authorization",
        "personal information",
        "signature",
        "applicant",
    ),
    "experience_letter": (
        "experience",
        "certificate",
        "employment",
        "designation",
        "tenure",
        "duties",
        "company",
    ),
    "relieving_letter": (
        "relieving",
        "relieved",
        "last working",
        "resignation",
        "clearance",
        "company",
    ),
    "payslip": (
        "salary",
        "payslip",
        "pay slip",
        "net pay",
        "gross",
        "earnings",
        "deductions",
        "basic",
    ),
    "offer_letter": (
        "offer",
        "appointment",
        "designation",
        "joining",
        "remuneration",
        "company",
    ),
}


# --------------------------------------------------------------------------- helpers


def _human_size(size: int) -> str:
    if size < 1024:
        return f"{size} B"
    if size < 1024 * 1024:
        return f"{size / 1024:.1f} KB"
    return f"{size / (1024 * 1024):.1f} MB"


def file_extension(filename: str) -> str:
    name = str(filename or "").strip().lower()
    if "." not in name:
        return ""
    return "." + name.rsplit(".", 1)[-1]


def detect_kind(data: bytes) -> tuple[str, str | None]:
    """Detect content kind from magic bytes (never trust the filename alone)."""
    if not data:
        return "missing", None
    if data.startswith(b"%PDF-") or b"%PDF-" in data[:1024]:
        return "pdf", "pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return "image", "jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image", "png"
    sample = data[:256]
    if sample and all(b in (9, 10, 13) or 32 <= b < 127 for b in sample):
        return "text", "text"
    return "unknown", None


# --------------------------------------------------------------------------- PDF text


def _decode_pdf_literal(raw: bytes) -> str:
    out = bytearray()
    i = 0
    length = len(raw)
    while i < length:
        ch = raw[i]
        if ch == 0x5C and i + 1 < length:  # backslash escape
            nxt = raw[i + 1]
            mapping = {
                ord("n"): 10,
                ord("r"): 13,
                ord("t"): 9,
                ord("b"): 8,
                ord("f"): 12,
                ord("("): 40,
                ord(")"): 41,
                ord("\\"): 92,
            }
            if nxt in mapping:
                out.append(mapping[nxt])
                i += 2
                continue
            octal = re.match(rb"[0-7]{1,3}", raw[i + 1 : i + 4])
            if octal:
                out.append(int(octal.group(0), 8) & 0xFF)
                i += 1 + len(octal.group(0))
                continue
            i += 1
            continue
        out.append(ch)
        i += 1
    return out.decode("latin-1", errors="ignore")


def _clean_text(text: str) -> str:
    printable = "".join(ch if 32 <= ord(ch) < 127 else " " for ch in text)
    return re.sub(r"\s+", " ", printable).strip()[:MAX_TEXT_CHARS]


def extract_pdf_text(data: bytes) -> str:
    """Best-effort text extraction from simple PDFs using only the stdlib."""
    chunks: list[bytes] = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", data, re.DOTALL):
        raw = match.group(1)
        try:
            raw = zlib.decompress(raw)
        except Exception:  # noqa: BLE001 - not a Flate stream or not compressed
            pass
        chunks.append(raw)
    if not chunks:
        chunks = [data]

    texts: list[str] = []
    for chunk in chunks:
        found: list[str] = []
        for match in re.finditer(rb"\(((?:\\.|[^\\()])*)\)\s*Tj", chunk):
            found.append(_decode_pdf_literal(match.group(1)))
        for match in re.finditer(rb"\[(.*?)\]\s*TJ", chunk, re.DOTALL):
            parts = [
                _decode_pdf_literal(inner)
                for inner in re.findall(rb"\(((?:\\.|[^\\()])*)\)", match.group(1))
            ]
            if parts:
                found.append("".join(parts))
        if not found:
            for match in re.finditer(rb"\(((?:\\.|[^\\()])*)\)\s*'", chunk):
                found.append(_decode_pdf_literal(match.group(1)))
        texts.extend(found)

    return _clean_text(" ".join(texts))


def _pdf_page_count(data: bytes) -> int | None:
    matches = re.findall(rb"/Type\s*/Page(?![a-zA-Z])", data)
    if matches:
        return len(matches)
    if data.lstrip().startswith(b"%PDF-"):
        return 1
    return None


# --------------------------------------------------------------------------- images


def _png_dimensions(data: bytes) -> tuple[int | None, int | None]:
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n":
        width = int.from_bytes(data[16:20], "big")
        height = int.from_bytes(data[20:24], "big")
        return width or None, height or None
    return None, None


def _jpeg_dimensions(data: bytes) -> tuple[int | None, int | None]:
    if not data.startswith(b"\xff\xd8"):
        return None, None
    i = 2
    length = len(data)
    sof_markers = {
        0xC0,
        0xC1,
        0xC2,
        0xC3,
        0xC5,
        0xC6,
        0xC7,
        0xC9,
        0xCA,
        0xCB,
        0xCD,
        0xCE,
        0xCF,
    }
    while i + 9 < length:
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        if i + 4 > length:
            break
        seg_len = int.from_bytes(data[i + 2 : i + 4], "big")
        if marker in sof_markers:
            height = int.from_bytes(data[i + 5 : i + 7], "big")
            width = int.from_bytes(data[i + 7 : i + 9], "big")
            return width or None, height or None
        if seg_len < 2:
            break
        i += 2 + seg_len
    return None, None


def _analyse_image(data: bytes, fmt: str) -> dict[str, Any]:
    """Decode the image (if Pillow is available) for dimensions + sharpness."""
    result: dict[str, Any] = {"width": None, "height": None, "sharpness": None}
    if fmt == "png":
        result["width"], result["height"] = _png_dimensions(data)
    elif fmt == "jpeg":
        result["width"], result["height"] = _jpeg_dimensions(data)

    try:
        from PIL import Image, ImageFilter, ImageStat  # optional, already installed locally

        with Image.open(io.BytesIO(data)) as img:
            img.load()
            width, height = img.size
            result["width"], result["height"] = int(width), int(height)
            gray = img.convert("L")
            gray.thumbnail((256, 256))
            edges = gray.filter(ImageFilter.FIND_EDGES)
            stat = ImageStat.Stat(edges)
            result["sharpness"] = round(float(stat.stddev[0]), 2)
    except Exception:  # noqa: BLE001 - Pillow may be absent or bytes may be partial
        pass
    return result


# --------------------------------------------------------------------------- tool: inspect_file


def inspect_file(
    filename: str, content_type: str | None, data: bytes | None
) -> dict[str, Any]:
    """Inspect a candidate upload and return facts used by the other tools."""
    info: dict[str, Any] = {
        "fileName": str(filename or "").strip(),
        "declaredContentType": str(content_type or "").strip() or None,
        "sizeBytes": len(data) if data is not None else 0,
        "sizeLabel": _human_size(len(data)) if data is not None else "0 B",
        "sha256": hashlib.sha256(data).hexdigest() if data else None,
        "extension": file_extension(filename),
        "detectedKind": "missing",
        "detectedFormat": None,
        "extensionAllowed": False,
        "extensionMatches": None,
        "contentTypeMatches": None,
        "text": "",
        "textLength": 0,
        "pages": None,
        "width": None,
        "height": None,
        "sharpness": None,
    }
    if not data:
        return info

    ext = info["extension"]
    expected = ALLOWED_EXTENSIONS.get(ext)
    info["extensionAllowed"] = expected is not None

    kind, fmt = detect_kind(data)
    info["detectedKind"] = kind
    info["detectedFormat"] = fmt

    if expected and kind != "unknown":
        info["extensionMatches"] = (kind, fmt) == expected
    elif not expected:
        info["extensionMatches"] = False

    declared = (info["declaredContentType"] or "").split(";", 1)[0].strip().lower()
    if declared and declared not in GENERIC_MIME_VALUES:
        expected_mime = ALLOWED_CONTENT_TYPES.get(declared)
        if expected_mime and kind in ("pdf", "image"):
            info["contentTypeMatches"] = (kind, fmt) == expected_mime

    if kind == "pdf":
        info["pages"] = _pdf_page_count(data)
        info["text"] = extract_pdf_text(data)
        info["textLength"] = len(info["text"])
    elif kind == "image":
        details = _analyse_image(data, fmt or "")
        info["width"] = details["width"]
        info["height"] = details["height"]
        info["sharpness"] = details["sharpness"]
    elif kind == "text":
        info["text"] = _clean_text(data[:MAX_TEXT_CHARS].decode("utf-8", errors="ignore"))
        info["textLength"] = len(info["text"])

    return info


# --------------------------------------------------------------------------- tool: evaluate_document_type


def _has_any(text: str, words: tuple[str, ...]) -> bool:
    return any(word in text for word in words)


def _name_tokens(candidate_name: str) -> list[str]:
    cleaned = re.sub(r"[^a-z\s]", " ", str(candidate_name or "").lower())
    return [token for token in cleaned.split() if len(token) >= 2]


def evaluate_document_type(
    doc_type: str,
    info: dict[str, Any],
    filename: str,
) -> tuple[str, str]:
    """Return ``(status, message)`` for document-type specific content checks."""
    if info["detectedKind"] in ("missing", "unknown"):
        return "skipped", "Document type content check skipped — no readable file content."

    text = info.get("text") or ""
    lower = text.lower()
    kind = info["detectedKind"]
    doc_key = str(doc_type or "").strip().lower()

    if doc_key == "pan_card":
        if text:
            match = re.search(r"\b[A-Z]{5}\d{4}[A-Z]\b", text.upper())
            if match:
                return "pass", f"PAN format detected in document text ({match.group(0)})."
            return "fail", "PAN number format (ABCDE1234F) was not found in the document text."
        return "warn", "Document content could not be parsed locally — verify PAN details manually."

    if doc_key == "aadhaar":
        if text:
            match = re.search(r"(?<!\d)(?:\d{4}[\s-]?){2}\d{4}(?!\d)", text)
            if match:
                return "pass", "12-digit Aadhaar number pattern detected in document text."
            return "fail", "Aadhaar number pattern (12 digits) was not found in the document text."
        return "warn", "Document content could not be parsed locally — verify Aadhaar details manually."

    if doc_key == "passport_photo":
        if kind != "image":
            return "fail", "Passport photo must be uploaded as a JPG or PNG image."
        width, height = info.get("width"), info.get("height")
        if not width or not height:
            return "warn", "Image dimensions could not be read — confirm the photo manually."
        if min(width, height) < 200:
            return "fail", f"Passport photo resolution is too low ({width}×{height}px)."
        ratio = width / height
        if 0.4 <= ratio <= 1.6:
            return "pass", f"Image dimensions look suitable for a passport photo ({width}×{height}px)."
        return "warn", f"Unusual dimensions ({width}×{height}px) for a passport photo — confirm manually."

    if doc_key == "resume":
        if text:
            if len(text) >= 100 and _has_any(lower, DOC_TYPE_KEYWORDS["resume"]):
                return "pass", "Resume content markers found in the document text."
            if len(text) >= 100:
                return "warn", "Text found but resume keywords were not detected — confirm manually."
            return "warn", "Very little text extracted from the resume — confirm manually."
        return "warn", "Resume content could not be parsed locally — verify manually."

    if doc_key in ("education", "address_proof", "bgv_form", "experience_letter", "relieving_letter", "payslip", "offer_letter"):
        keywords = DOC_TYPE_KEYWORDS[doc_key]
        if text:
            if _has_any(lower, keywords):
                return "pass", f"{doc_key.replace('_', ' ').title()} content markers found in the document text."
            return "warn", f"{doc_key.replace('_', ' ').title()} keywords were not found in the extracted text — confirm manually."
        return "warn", f"{doc_key.replace('_', ' ').title()} content could not be parsed locally — verify manually."

    if doc_key == "other":
        return "pass", "General document received."

    return "pass", "No document-type specific content rule is configured; stored for HR review."


# --------------------------------------------------------------------------- tool: match_candidate


def match_candidate(
    candidate_name: str,
    info: dict[str, Any],
    filename: str,
) -> tuple[str, str]:
    """Return ``(status, message)`` comparing the candidate name with file facts."""
    if info["detectedKind"] == "missing":
        return "skipped", "Candidate match skipped — no file content was attached."
    if info["detectedKind"] == "unknown":
        return "skipped", "Candidate match skipped — file content could not be read."

    tokens = _name_tokens(candidate_name)
    if not tokens:
        return "skipped", "Candidate name unavailable for matching."

    full_name = " ".join(tokens)
    clean_filename = re.sub(r"[^a-z0-9]+", " ", str(filename or "").lower())
    text_lower = (info.get("text") or "").lower()
    display_name = str(candidate_name or "").strip() or full_name.title()

    def token_in(token: str, hay: str) -> bool:
        return re.search(rf"\b{re.escape(token)}\b", hay) is not None

    # Prefer the document text when it is readable: a name printed in the file
    # is stronger evidence than the filename chosen by the candidate.
    if text_lower:
        if full_name in text_lower or all(token_in(t, text_lower) for t in tokens):
            return "pass", "Candidate name matches the extracted document text."
        found_in_text = [t for t in tokens if token_in(t, text_lower)]
        if found_in_text:
            return (
                "fail",
                f"Candidate name mismatch — document text only mentions "
                f"'{', '.join(t.title() for t in found_in_text)}', expected '{display_name}'.",
            )
        return (
            "fail",
            f"Candidate name mismatch — '{display_name}' was not found in the document text.",
        )

    # No readable text (image / scanned PDF without OCR): fall back to filename.
    if full_name in clean_filename or all(token_in(t, clean_filename) for t in tokens):
        return "pass", "Candidate name matches the uploaded filename (content not parsed locally)."
    found_in_filename = [t for t in tokens if token_in(t, clean_filename)]
    if found_in_filename:
        return (
            "warn",
            "Filename only mentions "
            f"'{', '.join(t.title() for t in found_in_filename)}' — candidate name could not be "
            "fully confirmed from the image/scanned content. Verify manually.",
        )
    return "skipped", "Candidate name could not be checked without readable text or a matching filename."
