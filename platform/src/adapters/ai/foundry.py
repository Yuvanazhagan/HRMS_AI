"""Azure AI Foundry adapter.

Works two ways, chosen by AI_AUTH:
    key    -> api-key header        (available today with Cognitive Services Contributor)
    entra  -> bearer token          (needs Foundry User)

Note the endpoint split, which costs people hours:
    *.cognitiveservices.azure.com   accepts api-key
    *.services.ai.azure.com/api/projects/...   Entra ID only, 401 on key
"""

from __future__ import annotations

import base64
import json
import mimetypes
import re
from typing import Any

import httpx

from src.config import Settings

SYSTEM = """You extract structured data from HR preboarding documents.
Return ONLY a JSON object. No prose, no markdown fences.

Schema:
{
  "document_type": "offer_letter|id_proof|education_certificate|payslip|pan_card|other",
  "fields": [
    {"name": "<snake_case field>", "value": "<string or null>", "confidence": <0.0-1.0>, "page": <int or null>}
  ]
}

Rules:
- Use null when a field is absent. Never invent values.
- confidence reflects how clearly the value appears in the source.
- Standard field names: candidate_name, dob, pan, uan, pf_number, employer,
  designation, doj, ctc, document_number, address, father_name.
"""

TEXT_SUFFIXES = {".txt", ".md", ".csv", ".json", ".log"}

OCR_PATH = "/providers/mistral/azure/ocr"


def _strip_fences(raw: str) -> str:
    raw = raw.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw)
    return raw.strip()


class FoundryClient:
    def __init__(self, settings: Settings):
        settings.require_ai()
        self.s = settings
        self._http = httpx.Client(base_url=settings.ai_endpoint, timeout=180.0)
        self._credential = None

    # -- auth -------------------------------------------------------------
    def _headers(self) -> dict[str, str]:
        h = {"Content-Type": "application/json"}
        if self.s.ai_auth == "entra":
            if self._credential is None:
                from azure.identity import DefaultAzureCredential

                self._credential = DefaultAzureCredential()
            token = self._credential.get_token("https://cognitiveservices.azure.com/.default").token
            h["Authorization"] = f"Bearer {token}"
        else:
            h["api-key"] = self.s.ai_key
        return h

    # -- transport --------------------------------------------------------
    def chat(
        self,
        model: str,
        messages: list[dict[str, Any]],
        max_completion_tokens: int = 1500,
        json_mode: bool = False,
    ) -> str:
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            # gpt-5-class models reject `max_tokens` with a 400. Use this name.
            "max_completion_tokens": max_completion_tokens,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        r = self._http.post("/openai/v1/chat/completions", headers=self._headers(), json=payload)
        if r.status_code >= 400:
            raise RuntimeError(f"foundry {r.status_code} on {model}: {r.text[:600]}")
        return r.json()["choices"][0]["message"]["content"] or ""

    # -- ports ------------------------------------------------------------
    def ocr(self, filename: str, data: bytes) -> str:
        """Mistral Document AI uses its own route, not chat completions.

        POST /providers/mistral/azure/ocr  ->  {"pages": [{"markdown": "..."}]}

        Sending this model to /openai/v1/chat/completions returns
        404 api_not_supported, because it is an OCR endpoint rather than a
        chat model. If the OCR route fails (quota, 429, provider outage) we
        fall back to a vision-capable chat model for images.
        """
        mime = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        b64 = base64.b64encode(data).decode()
        data_uri = f"data:{mime};base64,{b64}"
        doc_type = "document_url" if mime == "application/pdf" else "image_url"

        body = {"model": self.s.model_ocr, "document": {"type": doc_type, doc_type: data_uri}}
        reason = ""
        try:
            r = self._http.post(OCR_PATH, headers=self._headers(), json=body)
            if r.status_code < 400:
                pages = r.json().get("pages") or []
                text = "\n\n".join(p.get("markdown", "") for p in pages).strip()
                if text:
                    return text
                reason = "empty pages in OCR response"
            else:
                reason = f"{r.status_code} {r.text[:160]}"
        except Exception as exc:  # noqa: BLE001
            reason = str(exc)[:160]

        if mime.startswith("image/"):
            print(f"[ocr] mistral unavailable ({reason}) - falling back to vision model")
            return self._ocr_via_vision(data_uri)

        raise RuntimeError(f"OCR failed for {filename} and no vision fallback for {mime}: {reason}")

    def _ocr_via_vision(self, data_uri: str) -> str:
        content = [
            {"type": "text", "text": "Return every character of text in this document, reading order, no commentary."},
            {"type": "image_url", "image_url": {"url": data_uri}},
        ]
        return self.chat(self.s.model_main, [{"role": "user", "content": content}], 4000)

    def extract_fields(self, text: str, filename: str) -> dict:
        user = f"filename: {filename}\n\n--- document text ---\n{text[:60000]}"
        raw = self.chat(
            self.s.model_fast,
            [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}],
            max_completion_tokens=2000,
            json_mode=True,
        )
        try:
            return json.loads(_strip_fences(raw))
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"model returned non-JSON: {raw[:400]}") from exc

    def read_text(self, filename: str, data: bytes) -> str:
        """Text documents bypass OCR; everything else goes through the OCR model."""
        suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if suffix in TEXT_SUFFIXES:
            return data.decode("utf-8", errors="replace")
        return self.ocr(filename, data)
