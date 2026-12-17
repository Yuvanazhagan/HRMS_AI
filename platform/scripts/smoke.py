"""Run the document pipeline without starting the Functions host.

INPUT
    python scripts\\smoke.py                     every file in data\\inbox, one document each
    python scripts\\smoke.py a.png b.png         two documents (one per file)
    python scripts\\smoke.py --group a.png b.png one document made of both files (Aadhaar front+back)
    python scripts\\smoke.py --dedupe            use the persistent content-hash index

OUTPUT
    data\\out\\<timestamp>_<name>.json            full result (extraction + validation + duplicate)
    console                                     summary table, failed rules, output path
"""

from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:  # noqa: BLE001
    pass

from src.adapters.registry import get_ai, get_event_log, get_index, get_store  # noqa: E402
from src.config import get_settings  # noqa: E402
from src.services.extraction import run_document_set  # noqa: E402

INBOX = ROOT / "data" / "inbox"
OUT = ROOT / "data" / "out"


def _resolve(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (ROOT / p)


def _print_summary(label: str, out: dict) -> None:
    ex = out["extraction"]
    if ex is None:
        dup = out["duplicate"]
        print(f"\n{label}")
        print(f"  DUPLICATE - already uploaded as {dup['of_doc_id']}")
        print(f"  skipped: {', '.join(dup.get('skipped') or [])}")
        return

    print(f"\n{label}")
    print(f"  document_type : {ex['document_type']}")
    print(f"  attachments   : {ex['attachments']}  ({', '.join(ex['source_docs'])})")
    print(f"  text chars    : {ex['text_chars']}")

    print(f"\n  {'field':<18}{'value':<40}{'conf':>5}")
    print("  " + "-" * 63)
    for f in ex["fields"]:
        value = str(f["value"])
        if len(value) > 38:
            value = value[:35] + "..."
        print(f"  {f['name']:<18}{value:<40}{f['confidence']:>5.2f}")

    failed = [c for c in out["validation"] if not c["ok"]]
    print(f"\n  {'rule':<24}{'ok':<6}message")
    print("  " + "-" * 70)
    for c in out["validation"]:
        print(f"  {c['code']:<24}{'PASS' if c['ok'] else 'FAIL':<6}{c['message']}")

    print(f"\n  needs_review = {out['needs_review']}   failed rules = {[c['code'] for c in failed] or 'none'}")


def main() -> int:
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    group = "--group" in flags
    use_index = "--dedupe" in flags

    if args:
        paths = [_resolve(a) for a in args]
    else:
        paths = sorted(p for p in INBOX.glob("*") if p.is_file())

    missing = [p for p in paths if not p.exists()]
    if missing:
        for p in missing:
            print(f"not found: {p}")
        return 2
    if not paths:
        print(f"nothing to do - {INBOX} is empty")
        return 2

    documents = [paths] if group else [[p] for p in paths]

    s = get_settings()
    print(f"endpoint  = {s.ai_endpoint}")
    print(f"auth      = {s.ai_auth}")
    print(f"models    = {s.model_fast} / {s.model_ocr}")
    print(f"providers = storage:{s.storage} notify:{s.notify} events:{s.eventlog} "
          f"index:{s.index_provider if use_index else 'off'}")
    print(f"input     = {len(paths)} file(s) -> {len(documents)} document(s)")

    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    written: list[Path] = []

    for doc in documents:
        pairs = [(p.name, p.read_bytes()) for p in doc]
        out = run_document_set(
            pairs,
            ai=get_ai(),
            store=get_store(),
            events=get_event_log(),
            index=get_index() if use_index else None,
        )

        stem = "+".join(p.stem for p in doc)
        target = OUT / f"{stamp}_{stem}.json"
        target.write_text(
            json.dumps(
                {
                    "generated_at": datetime.now().isoformat(timespec="seconds"),
                    "inputs": [str(p.relative_to(ROOT)) for p in doc],
                    "providers": {
                        "storage": s.storage,
                        "notify": s.notify,
                        "eventlog": s.eventlog,
                        "index": s.index_provider if use_index else "off",
                        "ai_auth": s.ai_auth,
                        "model_fast": s.model_fast,
                        "model_ocr": s.model_ocr,
                    },
                    "result": out,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        written.append(target)
        _print_summary(f"--- {' + '.join(p.name for p in doc)} ---", out)

    print(f"\nwrote {len(written)} file(s) to {OUT.relative_to(ROOT)}:")
    for w in written:
        print(f"  {w.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
