---
type: object
title: HR screens (login + dashboard)
description: HR login at / and HR dashboard at /dashboard — create candidate and pipeline tabs on local mock React state, no API calls.
cluster: frontend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/frontend/app/dashboard/page.tsx
---

# HR screens (login + dashboard)

The HR side of the Next.js prototype: HR login at `/` (`app/page.tsx`) and the HR dashboard at `/dashboard` (`app/dashboard/page.tsx`) with "Create Candidate" and "Candidate Pipeline" tabs — all on in-browser mock state.

## Why this shape

Built UI-first by Sreenath on `HRMS_sreenath` before the backend existed (merged into `HRMS_YUVAN` at `dc74281`). Pages hold candidates in React `useState`; nothing is saved, no `fetch`/`/api/` call exists anywhere in `apps/frontend/app/`, and `next.config.ts` has no backend rewrite, so the backend's candidates never appear here yet.

## Shape

- `/` HR login — `apps/frontend/app/page.tsx` (126 lines): local `useState` fields; `handleLogin` (`:15`) pushes `/dashboard` (`:24`) with no backend call.
- `/dashboard` — `apps/frontend/app/dashboard/page.tsx` (609 lines): `Dashboard()` (`:19`) with `activeTab` state (`:21`) switching `create` / `pipeline` tabs (`:192-193`); `createCandidate` (`:45`) appends to local candidates with `stage: "Candidate Created"` and today's date, shows a message and switches to the pipeline tab; summary cards count local Draft / In Progress / Completed (`:244-254`); search + stage filter (`:129-138`); logout sets `window.location.href = "/"` (`:134`).
- Styling: Tailwind utility classes; shared `app/layout.tsx` (29 lines) and `app/globals.css`.

Citations: `apps/frontend/app/page.tsx:6-24`, `apps/frontend/app/dashboard/page.tsx:19-254`

## Connected to

- **owns:** HR browser screens
- **owned-by:** none
- **joins:** [ui-candidate-screens](ui-candidate-screens.md) (same app), [http-api](../backend/http-api.md) — **not connected yet** (contract exists, calls do not)
- **looks-like-but-is-not:** the real candidate list from `GET /api/candidates` — names/IDs shown here are mock and reset on refresh

## If you change this

- **Hits:** only these HR pages and their links to `/dashboard`; if you wire them, also [http-api](../backend/http-api.md) contract and `next.config.ts` (needs a rewrite or CORS).
- **Does not hit:** backend routes, Postgres, `start-dev.ps1`, tests.

## Surfaces

| Surface | Role |
|---|---|
| HR user in browser (`localhost:3000`, started by `start-dev.ps1`) | reads/writes in-memory only |
| Backend API | none today |

## See

- HR login: [apps/frontend/app/page.tsx](../../../apps/frontend/app/page.tsx)
- HR dashboard: [apps/frontend/app/dashboard/page.tsx](../../../apps/frontend/app/dashboard/page.tsx)
- App config: [apps/frontend/next.config.ts](../../../apps/frontend/next.config.ts)
