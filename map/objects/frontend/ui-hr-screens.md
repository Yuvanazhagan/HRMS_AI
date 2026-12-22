---
type: object
title: HR screens (login + dashboard)
description: HR login (mock) and HR dashboard at /dashboard — loads and creates candidates via /api through the Next.js rewrite proxy.
cluster: frontend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/frontend/app/dashboard/page.tsx
---

# HR screens (login + dashboard)

HR login at `/` (`app/page.tsx`, still mock) and the HR dashboard at `/dashboard` (`app/dashboard/page.tsx`), whose "Create Candidate" and "Candidate Pipeline" tabs now talk to the backend `/api/candidates` API through the Next.js rewrite proxy.

## Why this shape

Originally a UI-only prototype; the dashboard was wired to the backend API so candidates are stored in Postgres and creation triggers the welcome email. The browser still calls same-origin `/api/...`; `next.config.ts` forwards `/api/:path*` to `BACKEND_URL` (default `http://localhost:7071`), so no CORS setup is needed.

## Shape

- `/` HR login — `apps/frontend/app/page.tsx` (126 lines): local `useState` only; `handleLogin` (`:15`) pushes `/dashboard` (`:24`); still no backend login call.
- `/dashboard` — `apps/frontend/app/dashboard/page.tsx` (≈710 lines):
  - on load: `useEffect` calls `GET /api/candidates` and fills the table (`:47-68`); load failure is shown in `message`.
  - create: async `createCandidate` (`:74-146`) runs the same client-side checks, then `POST /api/candidates` with the form JSON (`:103-107`); non-2xx shows `data.error`; on success it prepends the server candidate, reads `welcomeEmail` (`:118-129`) and shows "Welcome email sent to …" or the failure reason, resets the form and switches to the pipeline tab.
  - submit button is disabled while submitting (`:474-481`).
  - summary cards / pipeline table / search / stage filter render whatever the backend returned.
- Proxy: `apps/frontend/next.config.ts:6` defines `BACKEND_URL` (env override), `:23-30` returns the `/api/:path*` rewrite.

Citations: `apps/frontend/app/dashboard/page.tsx:47-146`, `apps/frontend/next.config.ts:6-30`, `apps/frontend/app/page.tsx:15-24`

## Connected to

- **owns:** HR browser screens
- **owned-by:** none
- **joins:** [http-api](../backend/http-api.md) (`GET/POST /api/candidates` via proxy), [candidate-create](../../processes/candidate-create.md), [ui-candidate-screens](ui-candidate-screens.md) (same app)
- **looks-like-but-is-not:** the HR login at `/` is still mock — it does not call `POST /api/auth/login`; candidate login is also still mock

## If you change this

- **Hits:** browser UI; API contract of `GET/POST /api/candidates`; the Next rewrite in `next.config.ts`; proxy error message text.
- **Does not hit:** `candidates` table schema, [storage](../backend/storage.md), candidate-side pages, [start-dev-trigger](../dev/start-dev-trigger.md) (only serves the app on `:3000`).

## Surfaces

| Surface | Role |
|---|---|
| HR user in browser (`localhost:3000`, started by `start-dev.ps1`) | reads/writes via `/api` proxy |
| Backend API `http://localhost:7071/api/candidates` | reads/writes through rewrite |

## See

- HR login: [apps/frontend/app/page.tsx](../../../apps/frontend/app/page.tsx)
- HR dashboard: [apps/frontend/app/dashboard/page.tsx](../../../apps/frontend/app/dashboard/page.tsx)
- App config: [apps/frontend/next.config.ts](../../../apps/frontend/next.config.ts)
