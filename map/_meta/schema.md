# Map schema — closed node types

Two node types, copied from `_templates/`. No others without editing this file.

## `object` (a noun — file, type, module, contract)

```yaml
---
type: object
title: <short name shown in _index.md>
description: <one line for the cluster index>
cluster: backend | data | frontend | dev
universe: live | ghost | leftover
status: verified | stale | stub
verified: YYYY-MM-DD
branch: HRMS_YUVAN
entity: <repo-relative path to the owning file>
---
```

Required body sections: one-sentence lead, `## Why this shape`, `## Shape` (with `Citations: path:line`), `## Connected to`, `## If you change this` (**Hits** / **Does not hit**), `## Surfaces`, `## See`.

## `process` (a verb — a movement that actually runs)

```yaml
---
type: process
title: <movement name>
description: <one line>
status: verified
consumes: [../objects/<cluster>/<card>.md]
produces: [../objects/<cluster>/<card>.md]
---
```

Required body: one-sentence lead, `## Input → Movement → Output`, `## Why this shape`, `## Steps` (numbered, `path:line` citations), `## If you change this`, `## Surfaces`, `## See`.

## Rules

- `universe`: `live` = wired and used; `ghost` = present in schema/UI but no code path; `leftover` = not in working tree.
- `status: verified` requires `verified:` date, branch, and citations. A card with no citations is `stub`.
- Citations use repo-root-relative paths: `` `apps/backend/src/functions/app.py:35` ``.
- Relative markdown links in `See` / `Connected to` must resolve; `_tools/links.py` checks them.
- Naming: kebab-case slugs; one card per noun.
