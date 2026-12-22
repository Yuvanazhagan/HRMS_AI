---
type: object
title: Candidate screens (login, dashboard, personal info)
description: Candidate login, dashboard and Personal Information/BGV form using localStorage; six linked candidate routes are ghost (no page).
cluster: frontend
universe: live + ghost
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/frontend/app/candidate/
---

# Candidate screens (login, dashboard, personal info)

Candidate-side prototype: login at `/candidate/login`, dashboard at `/candidate/dashboard`, and a Personal Information/BGV form at `/candidate/personal-info` that persists to `localStorage` — plus six sidebar links whose pages do not exist.

## Why this shape

Mock-first UI: login accepts anything and pushes to the dashboard; the dashboard shows a hard-coded 70% progress and static step list; the form validates client-side and saves `candidatePersonalInfo` to `localStorage`. None of it calls the backend.

## Shape

- `/candidate/login` — `apps/frontend/app/candidate/login/page.tsx` (96 lines): `handleLogin` (`:12`) pushes `/candidate/dashboard` (`:22`); no backend check.
- `/candidate/dashboard` — `apps/frontend/app/candidate/dashboard/page.tsx` (235 lines): fixed `progress` 70 (`:21`); `sections` list (`:23-31`) with 7 links, only `/candidate/personal-info` exists; **ghost routes**: `/candidate/employment`, `/candidate/education`, `/candidate/address`, `/candidate/pf-uan`, `/candidate/bgv`, `/candidate/documents` (pushing `/candidate/employment` at `:164`); logout → `/candidate/login` (`:64`).
- `/candidate/personal-info` — `apps/frontend/app/candidate/personal-info/page.tsx` (655 lines): Fresher/Experienced toggle (`:19`), employment history rows, PF/UAN fields; `localStorage.getItem("candidatePersonalInfo")` on load (`:58`); `validateForm` (`:121`); `saveData("Draft"|"Submitted")` (`:176`) writes `localStorage.setItem` (`:202`) and pushes `/candidate/dashboard` (`:215`).
- Candidate pages make zero `fetch(`/`/api/` calls. `apps/frontend/next.config.ts` now rewrites `/api/*` → `BACKEND_URL` for the HR dashboard, but no candidate page uses it yet.

Citations: `apps/frontend/app/candidate/login/page.tsx:12-22`, `apps/frontend/app/candidate/dashboard/page.tsx:21-164`, `apps/frontend/app/candidate/personal-info/page.tsx:58-215`

## Connected to

- **owns:** candidate browser screens and localStorage state
- **owned-by:** none
- **joins:** [ui-hr-screens](ui-hr-screens.md) (same Next app; the `/api` rewrite exists for HR), [http-api](../backend/http-api.md) — **candidate pages not connected yet** (`/api/auth/login` unused from UI)
- **looks-like-but-is-not:** backend candidate records (`candidates` table) — localStorage holds unrelated form data

## If you change this

- **Hits:** only candidate pages and their links; if wiring the candidate login to the backend, call `POST /api/auth/login` through the existing `/api` rewrite and add the missing pages listed above.
- **Does not hit:** backend data, DB, `start-dev.ps1`, backend tests, HR dashboard wiring.

## Surfaces

| Surface | Role |
|---|---|
| Candidate user in browser (`localhost:3000`) | reads/writes localStorage only |
| Backend API | none today |

## See

- Source: [apps/frontend/app/candidate/](../../../apps/frontend/app/candidate)
- Next config: [apps/frontend/next.config.ts](../../../apps/frontend/next.config.ts)
