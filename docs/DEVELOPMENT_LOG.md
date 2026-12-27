# CivicEye: Development Log

Newest entries at the bottom. Record what was done, what was decided, and what went wrong.

## Build plan

| Step | Goal | Status |
|---|---|---|
| 0 | Laptop setup, repository created | Done (2026-12-27) |
| 1 | Design documents | Done (2026-12-27) |
| 2 | Docker, PostGIS, Django running, custom User model | Done (2026-12-27) |
| 3 | Authentication and the React shell | 3a done, 3b in review |
| 4 | Categories and reports with photos | Not started |
| 5 | Map and nearby search | Not started |
| 6 | Moderation and admin dashboard | Not started |
| 7 | MVP deployment | Not started |
| 8 | Verification, comments, follow | Not started |
| 9 | Duplicate detection | Not started |
| 10 | Analytics and hotspots | Not started |
| 11 | Notifications | Not started |
| 12 | Hardening | Not started |

## Entries

### 2026-12-27: Step 0
- Installed Node.js 22.24.0, Docker Desktop (Docker 29.10.2, Compose v5.8.1, WSL), Git 2.52.0.
- Created `C:\dev\civic-eye` with `backend/`, `frontend/`, `docs/` and ran `git init -b main`.

### 2026-12-27: Step 1
- Wrote the first drafts of the requirements, database design, API contract and architecture.
- Decisions D1 to D6 are listed at the end of `REQUIREMENTS.md`.
- Approved with all six defaults accepted (2026-12-27).
- Change after approval: email uniqueness is `unique=True` with lowercase storage instead of a `Lower("email")` constraint, because Django requires `USERNAME_FIELD` to be unique.

### 2026-12-27: Step 2
- Added `docker-compose.yml` (services `db` = `postgis/postgis:17-3.7`, `backend`), `backend/Dockerfile`, pinned `requirements.txt`.
- Django project `config` and app `users` with a custom `User` (email login, role field) created before the first migration.
- `/api/health/` reports database and PostGIS version.
- Tests: 5 user tests, health test, and a PostGIS `ST_DWithin` test (longitude first, distance in metres).
- Tested outside Docker on PostgreSQL 16 / PostGIS 3.4: 7 tests pass, `ruff` clean, `makemigrations --check` clean, health endpoint and admin login page respond. The Docker files themselves were not run by the author of this step; verify with the commands in the Step 2 notes.

### 2026-12-27: Step 2 verified, Step 3a
- Step 2 verified by the developer on Windows: Docker image `postgis/postgis:17-3.7` works, health endpoint reports PostGIS 3.7, admin login works, 7 tests pass. Committed as 2ec8094.
- Step 3a: auth endpoints (csrf, register, login, refresh, logout, me), role permission classes, throttling, Simple JWT with refresh rotation and blacklist.
- Found by a test: Simple JWT raises `AuthenticationFailed` (not `InvalidToken`) for a deactivated user, which DRF turned into a 403 on refresh. Fixed so it returns 401.
- Tested outside Docker (PostgreSQL 16 / PostGIS 3.4): 37 tests pass, `ruff` clean, no missing migrations, and a curl run of the full cookie flow behaved as designed.
- Known limitation: registering with an existing email reveals that the email is registered (account enumeration). Accepted for the MVP; revisit in Step 12.
- Known limitation: throttling uses the client IP; behind a proxy this needs a proxy setting. To be handled in Step 7 (deployment).

### 2026-12-27: Step 3a verified, Step 3b
- Step 3a verified by the developer on Windows: 37 backend tests pass, admin works. Committed as f12d112.
- Step 3b: Vite + React 19 + TypeScript + Tailwind 4 app in `frontend/`: API client with silent refresh, `AuthProvider`, protected and role routes, Login, Register, Account (edit display name), Home, Not found.
- Design choices: access token only in memory; one shared refresh call for simultaneous 401s (refresh tokens rotate, so parallel refreshes would invalidate each other); React StrictMode double-start does not cause a second refresh.
- Tested outside Docker: 25 Vitest tests, `tsc` build and `oxlint` clean. A headless Chromium run against the real Django + PostGIS backend through the Vite proxy passed: register, cookie flags (HttpOnly, path /api/auth/, SameSite=Lax), nothing in localStorage, reload keeps the login with exactly one refresh call, profile edit, logout survives reload, wrong-password message, login returns to the wanted page, duplicate email rejected.
- Not tested: Windows-specific behaviour; the browser console shows one expected 401 on `/api/auth/refresh/` on every anonymous visit (the app asks "am I logged in?" and the server says no).
- Removed from the dependency list for now: Leaflet, React-Leaflet, Recharts. They return in Steps 5 and 10.
