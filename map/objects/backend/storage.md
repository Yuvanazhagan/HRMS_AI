---
type: object
title: File storage (local FS + Azure Blob)
description: FileStore protocol with LocalFileStore and AzureBlobStore; only used by the health check today.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/adapters/storage/base.py
---

# File storage (local FS + Azure Blob)

Document-byte storage abstraction: a `FileStore` protocol (`put`/`get`/`exists`/`check`) with `LocalFileStore` (default) and `AzureBlobStore`, selected by `STORAGE`.

## Why this shape

No route uploads files yet, so the storage layer stays tiny and independent of the document schema. Local mode needs zero setup; Azure mode swaps in by env. `LocalFileStore` refuses path traversal and sanitises uploaded names.

## Shape

- `FileStore` protocol: `put(name, data) -> key`, `get(key) -> bytes`, `exists(key) -> bool`, `check() -> bool` (`apps/backend/src/adapters/storage/base.py:19-28`); `safe_filename()` keeps basename, strips unsafe characters, falls back to `"file"` (`:11-16`).
- `LocalFileStore(root)` (`local_fs.py:11-47`): keys are `12-hex_uuid + "_" + safename` (`:24-29`); `_resolve()` rejects absolute keys and escapes from root (`:16-22`); `get` raises `FileNotFoundError` (`:31-35`); `check()` writes/deletes a probe (`:40-47`).
- `AzureBlobStore(connection_string, container)` (`azure_blob.py:10-38`): lazy-imports `azure.storage.blob`, requires `BLOB_CONN`, uploads/downloads blobs; **untested locally** (no tests; unused while `STORAGE=local`).
- Chosen in `registry.get_storage()` (`registry.py:17-26`); default root `apps/backend/data/store` (ignored by git).

Citations: `apps/backend/src/adapters/storage/base.py:11-28`, `local_fs.py:11-47`, `azure_blob.py:10-38`, `apps/backend/src/adapters/registry.py:17-26`

## Connected to

- **owns:** document bytes abstraction
- **owned-by:** [runtime-config](runtime-config.md) (`get_storage()`)
- **joins:** [http-api](http-api.md) health route (`app.py:43`), [backend-tests](backend-tests.md) (local store only)
- **looks-like-but-is-not:** the `documents` / `document_files` / `document_index` tables in [database-schema](../data/database-schema.md) — schema only, no code path connects them to storage yet

## If you change this

- **Hits:** `GET /api/health` storage block; local files under `apps/backend/data/store`; future upload endpoints; `STORAGE` / `LOCAL_STORE` / `BLOB_*` env in [runtime-config](runtime-config.md).
- **Does not hit:** candidates API, `candidates` table, seed data, any frontend screen.

## Surfaces

| Surface | Role |
|---|---|
| `GET /api/health` | reads `check()` |
| [backend-tests](backend-tests.md) (`test_storage.py`) | reads/writes inside `tmp_path` only |
| Future document upload flow | none today |

## See

- Protocol: [apps/backend/src/adapters/storage/base.py](../../../apps/backend/src/adapters/storage/base.py)
- Local: [apps/backend/src/adapters/storage/local_fs.py](../../../apps/backend/src/adapters/storage/local_fs.py)
- Azure: [apps/backend/src/adapters/storage/azure_blob.py](../../../apps/backend/src/adapters/storage/azure_blob.py)
