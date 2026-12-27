# CivicEye: Development Log

Newest entries at the bottom. Record what was done, what was decided, and what went wrong.

## Build plan

| Step | Goal | Status |
|---|---|---|
| 0 | Laptop setup, repository created | Done (2026-12-27) |
| 1 | Design documents | Done (2026-12-27) |
| 2 | Docker, PostGIS, Django running, custom User model | In review |
| 3 | Authentication and the React shell | Not started |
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
