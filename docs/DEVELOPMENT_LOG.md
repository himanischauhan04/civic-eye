# CivicEye: Development Log

Newest entries at the bottom. Record what was done, what was decided, and what went wrong.

## Build plan

| Step | Goal | Status |
|---|---|---|
| 0 | Laptop setup, repository created | Done (2026-12-27) |
| 1 | Design documents | Done (2026-12-27) |
| 2 | Docker, PostGIS, Django running, custom User model | Done (2026-12-27) |
| 3 | Authentication and the React shell | 3a backend in review, 3b not started |
| 4 | Categories and reports with photos | Done (2026-12-27) |
| 5 | Map and nearby search | 5a, 5b, 5c done (2026-12-28) |
| 5.5 | Add and remove photos on a pending report | Done (delivered 2026-12-29) |
| 6 | Moderation and admin dashboard | 6a backend in review, 6b frontend not started |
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

### 2026-12-27: Step 3 verified, Step 4a
- Step 3b and the redesign verified by the developer on Windows and committed as b7a46fd. Step 3 is done.
- Step 4a: new `reports` app with Category, Report, ReportImage and StatusHistory; seven categories created by a data migration; endpoints `GET /api/categories/`, `GET/POST /api/reports/`, `GET/PATCH/DELETE /api/reports/{id}/`.
- Server-side rules: 1 to 5 photos checked by content and re-encoded (EXIF removed, random file names, resized); coordinates range-checked (NaN and infinity refused); 10 reports per user per day; REJECTED reports hidden from everyone except the owner and moderators (404, not 403); only the owner can edit or delete, only while PENDING; PATCH accepts text fields only; the first StatusHistory row is written with the report.
- The list query does not grow with the number of reports (a test compares query counts with 3 and 23 reports).
- Django admin: categories are editable; reports show status as read-only on purpose, because a status change must also write a history row (Step 6).
- Tested outside Docker (PostgreSQL 16 / PostGIS 3.4): 106 tests pass (37 earlier + 69 new), `ruff` clean, no missing migrations, migrations apply and reverse cleanly, and a `curl` run created a report with a photo and fetched the photo back.
- Known limitation: the daily limit counts existing rows, so deleting a pending report frees a slot. Acceptable for the MVP.
- Known limitation: the thumbnail is the first full-size photo (max 2560 px). Real thumbnails can be generated later with the cloud storage in Step 7.
- Photos are stored in `backend/media/` in development (git-ignored). Cloud storage comes in Step 7.

### 2026-12-27: Step 4a verified, Step 4b
- Step 4a verified by the developer on Windows: 106 backend tests pass, categories and admin work.
- Step 4b: new pages `/reports` (list with search, category, status, sort and pagination kept in the address), `/reports/:id` (photo gallery, details, history, edit and delete shown only when the server's `permissions` allow), `/reports/new` (form with up to 5 photo previews, browser geolocation or typed coordinates, address optional), `/my-reports`.
- The navbar now has Reports, My reports and Report a problem; on phones those links wrap onto a second row. Home and the auth pages use `flex-1` instead of a fixed height, so they fill the window whatever the navbar height.
- `api.ts` now sends `FormData` unchanged (no JSON content type) and has `delete`. Vite also proxies `/media`.
- Tested outside Docker: 57 Vitest tests (25 earlier + 32 new), `tsc`, `oxlint` and build clean. A headless Chromium run against the real Django + PostGIS backend passed: register, create reports with geolocation and photos, photos load through the proxy, list/search/filter/Back button, edit, a second user cannot edit or delete, anonymous users are sent to log in, unknown id shows "not found", delete.
- Code style: `src/` was formatted once with Prettier (no semicolons, single quotes, width 120). That touched earlier files too, without changing behaviour.
- Not tested: Windows-specific behaviour; geolocation on a real phone or laptop (the test used a simulated position).
- Planned for Step 5: replace the typed coordinates with a click-on-the-map picker (Leaflet), and add the map view of reports.

### 2026-12-28: Step 4 verified, Step 5a
- Step 4 verified by the developer on Windows (106 backend and 57 frontend tests pass) and committed.
- Plan approved: map page with pins, click-to-pin picker (no typed coordinates), "near me" search, OpenStreetMap tiles for now, default centre Goa. Extras scheduled: Step 5.5 add/remove photos on a pending report; Step 8 votes, comments and proof photos (after moderation in Step 6 and the MVP deployment in Step 7).
- Step 5a: `GET /api/reports/map/` (bounding box, at most 500 light markers, `truncated` flag) and `GET /api/reports/nearby/` (radius in metres, nearest first, paginated, `distance_m`). Both use the same visibility rules as the list, now kept in one function (`visibility_filter`).
- Both are PostGIS queries on the `geography` column (`ST_Intersects` and `ST_DWithin`), and tests confirm the GiST spatial index exists and that the planner can use it for both queries.
- A test found that the new actions were not public yet (401): fixed. Another test corrected my own expectation: PostGIS measures on the spheroid, so near the equator 0.009 degrees of latitude is 995 m, not 1001 m.
- Tested outside Docker (PostgreSQL 16 / PostGIS 3.4): 149 tests pass (106 earlier + 43 new), `ruff` clean, no missing migrations, and a `curl` run against a running server returned the expected markers and distances.
- Known limitation: the box edges are great-circle arcs (geography), not straight lines on the map. At city zoom this is invisible; at world zoom a marker very near the box edge might appear or not. Acceptable.

### 2026-12-28: Step 5a verified, Step 5b (Leaflet frontend)
- Step 5a verified by the developer on Windows (149 backend tests pass; map, nearby and the bad-radius 400 behave as expected).
- Step 5b: a `/map` page (pins coloured by status, popup with a link to the report, category and status filters kept in the address bar), "Reports near me" (browser location, distance choice 500 m / 1 km / 5 km / 20 km, circle on the map, list with distances), a click-to-pin location picker in the report form (typed latitude and longitude removed; the chosen spot is shown read-only), a mini map on the report page with a "See on the full map" link, and a Map link in the navbar.
- The map asks for pins only inside the visible box, after panning stops (250 ms), and keeps drawing the old pins until the new ones arrive. Longitudes are squeezed into -180..180 before the request, and the map cannot be dragged past the edge of the world.
- Pins are drawn with CSS (`divIcon`), because Leaflet's default marker pictures break under Vite.
- Tile pictures come from OpenStreetMap. The address and credit text are in `lib/map.ts` and can be replaced with the environment variables `VITE_TILE_URL` and `VITE_TILE_ATTRIBUTION` (no code change) when moving to MapTiler or Stadia.
- Tested outside Docker: 95 Vitest tests pass (57 earlier, 38 new or rewritten; react-leaflet is replaced by a small fake because jsdom cannot draw maps), `tsc`, `oxlint` and the production build are clean. A headless Chromium run against the real backend and the real Leaflet confirmed: creating reports by clicking the map, dragging the pin, the mini map, pins and popups, filters, near me with 1 km and 5 km, panning sending a new request, the mobile layout, no page errors, and no requests for Leaflet's default marker images.
- NOT verified in my environment: the actual map pictures (tiles), because the sandbox cannot reach openstreetmap.org. The developer must confirm the real map imagery and the look on a real phone.
- Known limitations: (1) reports at exactly the same spot draw on top of each other (clustering or fanning out can come later; duplicates are Step 9); (2) the click-to-pin map cannot be operated by keyboard alone, so keyboard users must use "Use my current location" (a search box for addresses can fix this later); (3) the public OpenStreetMap tile server is for light use only; (4) the near-me list shows the nearest 20 only.

### 2026-12-28: Step 5b verified, Step 5c (map opens where the reports are)
- Step 5b verified by the developer on Windows (95 frontend tests pass; real map tiles, pins, popups, picker, near me and mini map look right).
- Request: `/map` should open centred on the reports instead of always on Goa, and use Goa only when there are no reports.
- Backend: `GET /api/reports/map/extent/` (public, same visibility rules and `category`/`status` filters as the map). The pure function `reports/extent.py` builds the box from the newest 200 reports: 10th to 90th percentile of longitude and latitude (so one outlier cannot stretch it), 15% margin, minimum size about 1 km. With fewer than 10 reports nothing is trimmed, so every report is inside the box.
- Frontend: with no `?lat=&lng=` in the address, the map page asks for the extent once (using the filters in the address), shows "Finding reports..." for a moment, then opens fitted to the box (maximum zoom 17). If there are no reports, the answer is nonsense or the request fails, it opens on Goa. It never moves the map by itself afterwards, for example when the filters change. "See on the full map" links keep their own place.
- Tested outside Docker: 164 backend tests pass (149 + 15 new), `ruff` clean, no migration needed; 105 frontend tests pass (95 + 10), `tsc`, `oxlint` clean. A headless Chromium run against the real backend confirmed: the map opens on the Goa cluster and a report in Bengaluru did not drag the view away; filtering to a category whose only report is in Bengaluru opens on Bengaluru; no matches falls back to Goa; an address with a place skips the extent request; no page errors.
- Known limitations: with 10 or more reports, up to about 10% at the edges can sit just outside the opening view (that is the price of ignoring outliers); the dev server asks twice because React's development mode runs effects twice (production asks once).

### 2026-12-28 to 2026-12-29: Step 5c verified, Step 5.5 (photos on a pending report), selected pin
- Step 5c verified by the developer on Windows (164 backend and 105 frontend tests pass).
- Backend: `POST /api/reports/{id}/images/` and `DELETE /api/reports/{id}/images/{image_id}/`. The rules live in `reports/services.py`, not in the views: only the reporter, only while PENDING, 1 to 5 photos, same image checks as at creation. Both functions re-read the report with `select_for_update` and check the rules again on the fresh row, so a stale copy (a moderator moved the report on in the meantime) or two requests at once cannot break them. Removing renumbers the remaining photos from 0, and the file is deleted only after the database change commits (`transaction.on_commit`).
- Frontend: while editing, a Photos card shows each photo with Remove (asks "Yes, remove" / "Keep") and an "Add photos (N more allowed)" button. Changes are saved straight away and the page uses the server's answer. Nothing is sent if the choice is clearly wrong (type, size, too many); the text in the edit form is kept when photos change. The 5-photo constants moved to `lib/photos.ts`.
- Bug found by a test and fixed: after removing the photo being shown, the big picture's caption and highlighted thumbnail used the old position ("Photo 2 of 1"). They now use the clamped position.
- Selected pin on `/map`: the pin whose popup is open is drawn bigger (32 px against 22 px) with a white ring and a glow in its status colour, and is drawn above pins that overlap it. It follows Leaflet's `popupopen` and `popupclose`; a late "closed" from the previous pin does not clear the new highlight.
- Tested outside Docker: 194 backend tests (164 + 30 new), `ruff` clean, no migration. I broke four rules on purpose (no re-check on the fresh row, no renumbering, deleting the file before commit, no 5-photo limit) and each was caught by a test. 121 frontend tests (105 + 16), `tsc`, `oxlint` and the build are clean. A headless Chromium run against the real backend confirmed: adding 2 photos at once, the over-limit message, filling to 5 (Add disappears), Keep and Remove with the file really deleted from disk, text kept in the form, the last photo cannot be removed, another user sees no Edit button, the selected pin gets bigger and the highlight clears when the popup closes, no page errors.
- Not verified in my environment: map tile pictures (as before) and the look of the highlighted pin on real map imagery.
- Known limitations: two browser tabs editing the same report show the older photo list until the page is reloaded (the server is always right); a photo cannot be reordered or chosen as the thumbnail except by removing earlier ones.

### 2026-12-29: Step 6a (moderation and admin backend)
- Plan approved with the recommended choices: no separate "hide" flag (Rejected with a reason already hides a report from the public, decision D1), strict one-step moves, dashboard of counts, 30-day chart, average resolve time and role management, first admin via `createsuperuser`.
- `reports/workflow.py`: the rules as data and pure functions. Forward chain Pending, Under review, Acknowledged, In progress, Resolved; Rejected from any open status; only an admin can reopen (to Under review). A note is required for a rejection and for a reopening (a small addition to the plan: the history is public, so a reopening should say why too).
- `services.change_status` is the only code that changes a status. It reads the report again under a database lock and decides on that fresh row, writes the history row, sets or clears `resolved_at`. `POST /api/reports/{id}/status/` is a thin view over it. `permissions.allowed_next_statuses` tells the frontend which moves exist.
- Moderation: `GET /api/moderation/reports/` (all reports, oldest first, filters and search) and `GET /api/moderation/summary/`. Admin: `GET /api/admin/stats/` and `GET/PATCH /api/admin/users/`. Role changes cannot be made on yourself, and a role change takes effect on the next request, even with an old token.
- Tested outside Docker: 261 backend tests pass (194 + 67 new), `ruff` clean, no migration needed. A deliberate-breakage check (skipping steps allowed, moderator may reopen, no reason needed, stale copy trusted, `resolved_at` not cleared, history row not written, own role changeable) was caught by a test every time. A run against the live server with real logins confirmed the flow: citizen refused, moderator moves a report, skipping and missing-note refused, moderator refused on admin stats, admin promotes and the old token works as a moderator immediately.
- A bug found by my own tests during this step: the view passed the field name `status` to a service that expected `new_status` (every call failed with 500 until fixed).
- Known limitations: role changes are not logged anywhere yet (an audit log comes with hardening); moderators may change the status of their own reports; users cannot be deactivated from the app yet (Django admin can); `average_resolution_hours` counts only reports that have a `resolved_at`.

### 2026-12-29: Step 6a verified, Step 6b (moderation and admin screens)
- Step 6a verified by the developer on Windows (261 backend tests pass) and committed as `92b7187`.
- `/moderation` (moderators and admins): a count per status (click one to filter), search, category, status and sort filters kept in the address bar, and a list with the report age. Oldest first by default, so nothing waits forever. The page tells you how long the oldest pending report has waited.
- "Change status" box on the report page, shown only to moderators and admins. It lists only `permissions.allowed_next_statuses` from the server, asks for a note (marked required for Rejected and for a reopen) and shows the server's messages if a move is refused. A moderator looking at a Resolved or Rejected report is told that only an admin can reopen it. The history list already showed notes, so the note appears there at once.
- `/admin` (admins only): total, resolved, average time to resolve and user tiles; a Recharts bar chart of new reports per day (7, 30 or 90 days); counts by status and category; a people table with search, role filter, paging and a role selector per person (your own row is disabled; the server also refuses it). The chart library loads only when this page is opened (`React.lazy`), which keeps the main file at about 490 kB instead of about 910 kB.
- Navbar: "Moderation" for moderators and admins, "Admin" for admins. The route guard (`ProtectedRoute minimumRole`) only decides what the screen shows; Django still checks every request.
- Bug found by the browser run and fixed: opening a report link directly, or refreshing, asked the server before the login was restored. A rejected report is hidden from anonymous visitors, so its owner or a moderator saw "Report not found". The page now waits for the login check and asks again if the logged-in person changes. A test covers it (it fails on the old code).
- Fixed: the extra navbar links pushed the "Report a problem" button off the screen on a phone; the link row now wraps.
- Tested outside Docker: 142 frontend tests (121 + 21 new), `tsc`, `oxlint` and the build are clean. A headless Chromium run against the real backend with a citizen, a moderator and an admin confirmed: the citizen sees no staff links or box and is blocked from both pages; the moderator's reject-without-note is refused with the server's message; a valid move shows in the history with the note, and the owner sees it; the owner loses Edit after the move; a moderator cannot reopen but an admin can (note required); the chart draws bars; the admin's own role selector is disabled; promoting a citizen gives them the Moderation link after a reload; no horizontal scrolling at 390 px; no page errors.
- Not verified in my environment: the map pictures (as before) and how the chart and tables look on your screen and phone.
- Known limitations: the queue and people lists show 20 per page; the chart has no export; there is no way to deactivate a user from the app yet; role changes are not logged yet (hardening step); other pages (like the public list) still load before the login is restored, so a logged-in owner's rejected reports can be missing from a list on first load until it is reloaded.

### 2026-12-30: Step 7a (backend ready for production)
- Step 6b verified by the developer (142 frontend tests) and committed as `a8f1ff8`. Note from her run: the first Admin dashboard test took about 10 s on her machine because the page is loaded on demand; it is made faster in 7b.
- **Hosting choices (checked against the providers' own pages on 2026-12-29):** database on **Neon** (free plan: 1 GB per project, compute pauses after 5 minutes idle and wakes on the next request; PostGIS is a Neon-supported extension). Not Render's free Postgres: it expires 30 days after creation and is deleted after a 14-day grace period. Not Supabase: free projects pause after 7 days of low activity. Backend on **Render** free web service (sleeps after 15 minutes without traffic, about one minute to wake, 750 free hours a month, disk wiped on every deploy). Website on **Vercel**. Photos on **Cloudinary**.
- `DATABASE_URL` is read when present (Neon/Render style); the separate `POSTGRES_*` values still work locally. Parser in `config/dburl.py`; its error messages never contain the password.
- Photos: `config/storage.py` is a small Django storage class for Cloudinary, used only when `CLOUDINARY_URL` is set. The report code did not change, because it already deleted files through Django's storage interface (after the database commit). The Pillow re-encode and EXIF removal still run before anything is uploaded.
- Security settings when `DJANGO_DEBUG` is off: HTTPS redirect (the health check is exempt because the host's check uses plain HTTP), Secure cookies, HSTS (1 hour for now, raise it when HTTPS is proven), no-sniff, no framing, trust of the proxy's `X-Forwarded-Proto`. Two advisory HSTS options (include-subdomains, preload) are off on purpose and silenced in the settings with the reason written next to them.
- Rate limiting behind proxies: DRF reads the visitor's address `NUM_PROXIES` places from the end of `X-Forwarded-For`. The number is set by environment variable (default 0 = development). Tests prove that inventing addresses on the left of the header does not dodge the limit. `/api/health/` can show the address the limiter sees when `HEALTH_SHOW_NETWORK_INFO=True`, to pick the right number on the first deploy; leave it off otherwise.
- `CSRF_TRUSTED_ORIGINS` has its own variable (default: the CORS list). Needed because the browser's Origin is the Vercel address while Django sees Render's.
- WhiteNoise serves the admin's CSS and JS; gunicorn runs the app with **one process and 4 threads** because the rate limiter's counters live in memory (more processes would each count separately). A shared store (Redis) is on the hardening list.
- `Dockerfile.prod` (collects static files at build, runs as a non-root user, runs `migrate` then gunicorn) and `.env.production.example` (names only, no real values). `.dockerignore` now also excludes `.env*`, tests and Dockerfiles.
- Tests: 282 backend tests pass (261 + 21 new), `ruff` clean. Django's own `check --deploy` checklist has no security warnings with the production settings (a test runs it, and a second test proves it fails on an insecure setup). Seven deliberate breakages were caught (cloud delete without invalidate, overwrite allowed, HTTPS redirect off, health check not exempt, `NUM_PROXIES` removed, insecure CSRF cookie, password not decoded).
- Also tried locally: gunicorn with production-style settings against the sandbox PostGIS: migrations run at start, health works over plain HTTP, other API calls over plain HTTP are redirected to HTTPS and work with the proxy header, admin CSS is served with the right type, HSTS/no-sniff/no-frame headers present, the refresh cookie is HttpOnly + Secure + SameSite=Lax, and `/api/health/` reports the address from the right place in `X-Forwarded-For`.
- **Not verified in my environment:** building `Dockerfile.prod` (Docker Hub is blocked here), real uploads to and deletes from Cloudinary (I tested the code with the upload and delete calls replaced by test doubles, and the URL it builds with a sample account), a real Neon connection with SSL, and what Render's and Vercel's proxies put in `X-Forwarded-For`. The first real deploy checks these; `docs/DEPLOYMENT.md` (7b) will say how.
- Known limitations: throttle counters are in memory (reset at every restart or wake-up); the free backend sleeps, so the first request after a quiet period takes about a minute; the Neon database wakes quickly after its own pause.

### 2026-12-30: Step 7a verified, Step 7b (deploy files and guide)
- Step 7a verified by the developer on Windows (282 backend tests pass) and committed as `9c4065d`. One run showed a failure in `test_planner_can_use_the_index_for_the_map_and_for_nearby` that passed when run alone.
- **Cause of that failure (my reading, not reproduced):** the test asked Postgres to explain the whole map query, including "newest first" sorting. With only 20 rows, Postgres can legitimately choose another index to get the order, and its choice depends on table statistics that differ between runs. The test now explains only the spatial filter (sorting removed), which is what it is meant to prove. It passed 25 of 25 repeated runs here; I never saw the original failure, so I cannot prove this was the cause.
- `frontend/vercel.json`: forwards `/api/*` to the Render service (the host name is a placeholder you replace), sends every other address to the React app, and sets three security headers. `frontend/.env.example`: the optional map tile variables (names only; the code already read them since Step 5b).
- Admin dashboard test: the page is now loaded once before the tests start, so the first test no longer pays for compiling the chart library inside its 5-second limit.
- `docs/DEPLOYMENT.md`: step-by-step guide for Neon, Cloudinary, Render and Vercel, how to find `NUM_PROXIES`, how to create the first admin without a Render shell (run `createsuperuser` locally against the Neon URL), a smoke test, rollback and a troubleshooting table.
- Tests: 282 backend and 142 frontend tests pass here; `tsc`, `oxlint` and the build are clean; `vercel.json` is valid JSON.
- **Not verified:** that Vercel passes the trailing slash and the `Set-Cookie` header through the `/api` forwarding, that Render's free plan accepts `Dockerfile.prod` as written, and the number of addresses in `X-Forwarded-For`. These are checked at the first deploy (guide steps 5 and 6).

### 2026-12-30: Step 7 live, Step 8a (votes, comments, follow, proof photos: backend)
- Step 7 is live on Vercel + Render + Neon (+ Cloudinary). The developer's smoke test passed. Still to do: set `NUM_PROXIES` (guide step 6); until then every anonymous visitor shares one 100-per-minute limit, because the limiter sees the proxy's address.
- Step 7b verified and Step 8 plan approved with defaults E1 to E7.
- **New tables** (migration `0003_community`): `Vote` (one per person per report, unique constraint; kind checked by the database), `Comment` (soft-hide with who and when), `Follow` (unique per person and report), `ProofImage` (a photo that belongs to exactly one vote OR one comment, enforced by a CheckConstraint, plus unique positions per parent).
- **Rules:** the reporter cannot vote on their own report (D3); votes and comments are open on every status except Rejected; votes never change a status; one vote per person, changeable and withdrawable; changing the verdict drops the old photos (they were proof of the old claim); comments up to 1000 characters, no editing, the author deletes, moderators hide and unhide (the public sees a placeholder, staff still see the text and who hid it); you follow your own report and any report you comment on.
- **Same safety pattern as before:** services lock the report row and re-check the rules on the fresh row (tests: a stale copy that is still PENDING cannot sneak a vote or comment onto a report that was just rejected); photo files are deleted only after the database commit; photos use the existing validation and re-encoding.
- **Bug class avoided on purpose:** deleting a report cascades to its votes and comments and THEIR photos, so `delete_report` now also collects the proof photo files. A test (and the live check) confirm no orphaned files.
- **Counts without slowing lists:** vote counts and the visible-comment count come from correlated subqueries in the same query as the report (not joins, so counts never multiply). A test fails if the list starts asking the database once per row.
- **Detail response** gains `community` (`can_vote`, `can_comment`, `can_follow`, `my_vote`, `is_following`, `followers_count`); list rows gain `vote_counts` and `comments_count`; the moderation queue therefore shows the evidence too; `GET /api/reports/?following=true` lists followed reports.
- **Rate limits** per logged-in person, writes only: 60 votes, 30 comments, 60 follows per hour (so they do not depend on `NUM_PROXIES`). Reading is never limited by these.
- Tests: 356 backend tests pass (282 + 74 new), `ruff` clean, no missing migrations. 16 deliberate breakages were all caught: owner may vote, rejected stays open, stale-row checks removed (votes and comments), hidden text and hidden photos leaking, report delete leaving proof files, verdict change keeping old photos, throttle counting reads, moderators allowed to delete comments, evidence listing no-photo votes, hidden comments counted, comment or creation not following, photo limit missing in the service, withdraw doing nothing.
- A live check against a running server with real logins (owner, voter, moderator) passed: owner's own vote refused (403), vote with 2 photos, counts, public evidence list, comment with a photo, citizen hide refused, moderator hide (public placeholder, staff full view), "following" list, report delete leaves no proof files on disk.
- **The planner test, fixed properly:** `test_planner_can_use_the_index_for_the_map_and_for_nearby` failed again in a full run. This time I captured the plan: Postgres started from the users table (it believed there was one user) and filtered the location afterwards, because the query joins the reporter. That is a legitimate choice that depends on statistics, not a missing index. The test now asks about the report table alone (`.values("id")`: no joins, sorting or counts), which is exactly the claim (the spatial filter can use the GiST index). 0 failures in 15 repeats and 1 more full run; dropping the index makes it fail.
- **Not verified:** real Cloudinary uploads of proof photos (same storage class as report photos, tested with test doubles) and anything about the frontend (8b).
- Limitations: photos on a vote can only be removed by withdrawing the vote or changing the verdict; comments cannot be edited; no "report this comment" yet (hardening); a hidden comment's author sees the placeholder like everyone else; follows do nothing until Step 11 (notifications).

### 2026-12-31: Step 8b (votes, comments, follow, proof photos: frontend)
- Step 8a verified by the developer (356 backend tests) and committed as `675635e`.
- **Report page** now has, under the description: "Is this still a problem?" (three choices with counts, optional proof photos, save / update / withdraw), "Photo evidence" (who said what, with thumbnails, "Show more"), and "Comments" (post with up to 3 photos, delete your own after a confirm, moderators hide and unhide). A Follow button with the followers count sits next to Edit / Delete.
- **What the screen explains to the user:** the reporter is told they cannot verify their own report; anonymous visitors see read-only counts and a login link; on a Rejected report voting and commenting say they are closed; changing your answer warns that earlier proof photos are removed.
- **Lists:** report cards show "N votes / N comments" when there are any; a "Following" checkbox (logged-in only, `?following=true` in the address) on the reports list; moderation queue rows show the three vote counts (still exists / already fixed / incorrect).
- **Server is the source of truth:** after voting, posting or deleting a comment the page re-reads the report, so counts, `my_vote` and the follow state (commenting follows the report) always come from the server. The Follow button is re-created when those values change so it never shows stale state.
- **Comments are loaded** for anyone logged in (the count leaves out hidden comments, but moderators must see them and an author can still delete their own hidden comment) and for anonymous visitors only when the count is above 0.
- `PhotoPicker` gained `max`, `optional` and `label` (default behaviour unchanged for new reports).
- Tests: 158 frontend tests pass (142 + 16 new: vote with photo, change-answer warning and withdraw, own report, anonymous, rejected, evidence list, post / empty / delete / hide / placeholder / anonymous comments, follow toggle, card counts, Following filter). `tsc`, `oxlint` and the build are clean. Deliberate breakages caught: empty comments allowed, no warning on changing an answer, Following filter shown to anonymous visitors.
- Chromium against the real 8a backend: owner cannot vote and is auto-following; a neighbour votes with 2 photos (evidence shows 2), comments with a photo (auto-follows), sees the warning, withdraws; moderator hides the comment, the owner sees the placeholder; the author deletes their own comment; the Following filter works; an anonymous visitor on a 390 px phone has no horizontal scroll; no page errors.
- **Not verified:** real Cloudinary photos on votes and comments, real map tiles.
- Limitations: a comment's text is not editable; no "report this comment"; the follow button does not notify yet (Step 11); the report list can show the old vote counts until it is reloaded.

### 2026-12-31: Step 9a (email codes: backend)
- Step 8b verified and committed as `fbc5a67`; a small layout fix (filter bar on one row, shorter card photos, 4 columns on wide screens) was delivered separately.
- **Decisions:** Brevo or Gmail SMTP for sending (setup in `docs/EMAIL_SETUP.md`); unverified accounts cannot log in (403 with `code: "email_not_verified"`); every user that exists when the migration runs is marked verified.
- **New:** `User.email_verified`; table `EmailCode` (migration `0002_email_verification`); `users/codes.py` (make, send, check); endpoints `verify-email`, `resend-code`, `forgot-password`, `reset-password`; register now returns `{email, detail}` and does NOT log in.
- **Code rules:** 6 random digits (`secrets`), stored only as an HMAC-SHA256 keyed with `SECRET_KEY` (and bound to user + purpose); valid 10 minutes; single use; 5 wrong guesses kill it (a 6-digit code has only 1,000,000 possibilities, so the attempt limit is what makes it safe); at least 60 s between codes; at most 5 per hour per account and purpose; 20 code requests per hour per IP; constant-time comparison.
- **No account probing:** wrong, expired, used, unknown address and "already verified" all give the same 400; resend and forgot-password always answer 200 with the same text. The one exception is that login with the CORRECT password for an unverified account says so (the person needs to know what to do).
- **Reset password:** the code is checked without being spent, then the new password is validated (a weak password does not burn the code), then the code is spent, the password changed and all the account's refresh tokens blacklisted (other devices are logged out).
- **Unfinished sign-ups:** signing up again with an address that never verified replaces the old attempt (so nobody is locked out of their own address); a verified address is still refused. Accounts made with `create_user`, `createsuperuser` or the Django admin are verified; only public sign-up starts unverified.
- If the email cannot be sent: the code row is deleted, the person gets 503 "try again", and the log records only the error type (never the code).
- Tests: 400 backend tests pass (356 + 44 new), `ruff` clean, no missing migrations. A live run on a real server (code read from the console mail backend) passed: register (no cookie), login blocked, wrong code, right code logs in, forgot, weak password refused without burning the code, reset, old password dead, new works. Deliberate breakages: 14 of 16 caught at first; I added tests for the other gaps (master code, verifying an already verified account, migration default) and they are caught now. Two mutations are equivalent, not gaps: "older codes are not marked used" and "purpose ignored in the lookup" change nothing visible, because only the newest code is ever checked and the purpose is part of the hash. They stay as defence in depth.
- **IMPORTANT, deploy order:** the live frontend still expects register to log in. Pushing 9a alone to `main` (Render auto-deploys it) would break sign-up and login for NEW accounts on the live site until 9b is deployed. Commit 9a locally, and push 9a and 9b together. Also set the email variables in Render first (`docs/EMAIL_SETUP.md`), otherwise codes are only printed in the server log.
- Django 6.1 prints a deprecation notice for the `EMAIL_BACKEND` setting (new name: `MAILERS`, removed in 2028). It works today; revisit in the hardening step.
- **Not verified:** real mail delivery (Brevo/Gmail) and whether codes land in spam; I used Django's in-memory and console backends.
- Limitations: no CAPTCHA on sign-up; per-IP limits share one counter until `NUM_PROXIES` is set; account enumeration is still possible on sign-up (a verified address says "already exists"), as noted earlier.

### 2026-12-31: Step 9b (email codes: frontend)
- Step 9a verified (400 backend tests) and committed locally (not pushed). Gmail SMTP variables were set on Render.
- **Screens:** `/verify-email` ("Check your email": one numeric 6-digit field, digits only, browser can autofill it, "Send a new code" with a 60 s countdown), `/forgot-password` (email, always moves on), `/reset-password` (email if not carried over, code, new password twice). Login has a "Forgot password?" link and shows a green notice after a reset.
- **Flows:** Register → code screen (NOT logged in) → right code logs in. Login with an unverified account (403 `email_not_verified`) → code screen with a notice and the email already filled; "Send a new code" is available at once there (right after sign-up it starts with the 60 s pause because a code was just sent). Reset success → Login with a notice.
- **Why one field instead of six boxes:** six boxes break pasting, autofill and screen readers; one `inputMode="numeric"` field with `autocomplete="one-time-code"` works everywhere.
- `describeError` now shows a plain `{detail}` 400 as a message (not "fix the highlighted fields") and our own 429 `{detail, retry_after}` text.
- `AuthState.register` no longer logs in; new `verifyEmail`. New hook `useCountdown`.
- Tests: 171 frontend tests (158 + 13 new). Ten deliberate breakages all caught (unverified login not detected, register skipping the code screen, digit filter removed, short code sent to the server, countdown lock removed, mismatched passwords unchecked, plain 400 message lost, no notice after reset, weak-password error hidden, not logged in after verify). `tsc`, `oxlint`, build clean.
- Chromium against the real 9a backend (codes read from the console mail backend) at 390 px: sign-up, wrong code message, right code logs in, forgot, weak password refused, reset, login with the new password, unverified login lands on the code screen with the notice, no sideways scroll, no page errors. (A test script race with React Router's transition looked like a bug for a while: Playwright typed into the old page during the route change. It is not an app bug.)
- **Not verified:** real email delivery through Gmail, and whether the codes reach spam.
- **Deploy:** push 9a and 9b together. The Render variable `EMAIL_BACKEND` is not needed (the code picks SMTP when `EMAIL_HOST` is set); it is ignored.

### 2026-12-31: Step 9c (fix: send the codes over HTTPS, not SMTP)
- **Problem found on the live site:** sign-up and forgot-password answered 503; Render's log said `Could not send SIGNUP email code to user 5: OSError`. Free Render web services block outbound SMTP ports 25, 465 and 587 (since 26 Sept 2025), so Gmail SMTP on 587 cannot connect. This could not show in my sandbox tests (they use the in-memory/console mail backends): the not-yet-verified part I had listed was exactly this.
- **Fix:** `config/brevo_backend.py`, a Django email backend that POSTs to Brevo's HTTPS API (`https://api.brevo.com/v3/smtp/email`, header `api-key`, expects HTTP 201) using only the standard library. Chosen in settings when `BREVO_API_KEY` is set; otherwise SMTP when `EMAIL_HOST` is set; otherwise the console. `users/codes.py` is unchanged because it already sends through Django's `send_mail`.
- Errors: any non-201 answer or network failure raises, the code row is deleted, the person gets the 503 "try again" message, and the log shows Brevo's reason (never the message body, which holds the code).
- Tests: 409 backend tests (400 + 9 new, incl. a real HTTP round-trip to a local fake server). Five deliberate breakages caught (wrong header name, accepting any status, wrong payload, swallowing errors, logging the body). `ruff` clean.
- **Still not verified:** an actual email arriving from Brevo (needs her Brevo key); deliverability from a Gmail sender address.
- Setup steps: `docs/EMAIL_SETUP.md` (rewritten).

### 2027-01-01: Step U1 (UI polish, part 1: foundation)
- Step 9 finished and live (`f73be22`): Brevo HTTPS API for codes, `NUM_PROXIES=3`, `HEALTH_SHOW_NETWORK_INFO` removed.
- **Approved plan for the UI polish step** (G1 stats endpoint yes, G2 home-made typed dictionary instead of react-i18next, G3 contact form through Brevo, G4 theme follows the device until the visitor chooses, G5 translate public + citizen pages, staff pages stay English). Split: U1 foundation, U2 pages (Home, Reports list/cards, Report detail), U3 FAQ + Contact + remaining translations. Step 10 (duplicates) comes after U3.
- **Dark theme:** `<html data-theme="dark|light">`. The pages are written with the slate scale, so the dark theme reverses that scale in `index.css` and cards use a new `bg-surface` token (white / raised navy); the 39 hard-coded `bg-white` became `bg-surface`. Regions that are navy in both themes (navbar, hero, sign-in pages) carry `.scale-light` and keep the normal scale. Blue text links get a lighter blue in dark mode; blue button backgrounds do not. A tiny script in `index.html` sets the theme (and page language) before the first paint, so there is no white flash. Toggle (sun/moon) in the navbar; choice saved under `civiceye-theme`; with no saved choice it follows the device setting, even when that changes while the page is open. Map tiles stay light.
- **Languages:** `src/i18n/en.ts` holds the keys, `hi.ts` must provide every key (the compiler checks), `languages.ts` is the list (add a language = one file + one line). `t(key, {values})` fills `{name}` and falls back to English for a missing word. Dates and numbers use `Intl` for the language (Hindi gets Indian digit grouping). A native `<select>` in the navbar switches language; the choice is saved under `civiceye-lang` and sets `<html lang>`. In U1 only the navbar, footer and the two toggles are translated; pages follow in U2/U3.
- **Compact:** root font size 15px (everything rem-based gets about 6% tighter at once); navbar is one 48px row at every width, with the links in a dropdown menu below `md`; new footer.
- **Backend:** public `GET /api/stats/` (`filed`, `pending`, `resolved`; Rejected never counted; one query; cached 60 s). Used by the new Home page in U2.
- Tests: 185 frontend (171 + 14 new: theme default / toggle / saved choice beats the device / follows a device change / garbage in storage; language switch, saved language, unknown saved language, `{values}`, fallback to English, Intl formats, no blank Hindi key; phone menu; footer) and 416 backend (409 + 7 new for stats: anonymous, empty site, Rejected never counted, same for owner and moderator, every open status is pending, cache header, one query). `tsc`, `oxlint`, build clean.
- Checked in Chromium (light and dark, 360 / 390 / 768 / 1280 px, Home, Reports, Map, New report, Account, Report detail): no sideways scrolling, no page errors.
- Not yet done (by design): the compact Home, Reports list and Report detail layouts (U2); FAQ, Contact, more translations (U3). Hindi wording should be read by a Hindi speaker before it is called final.

### 2027-01-01: Step U2 (UI polish, part 2: pages)
- **Home** is now a light, calm page (no dark hero, no map backdrop): short headline and one-paragraph pitch, sign-up/log-in buttons (or Report / Browse when logged in), a three-number strip from `GET /api/stats/` (shows dashes while loading or if the call fails), category chips (from `/api/categories/`, each links to `/reports?category=<slug>`), the 8 newest real reports as compact cards with a "View all reports" link, and a three-step "How a report gets fixed" row. Uses the same `bg-surface` / slate tokens, so the dark theme follows automatically.
- **ReportCard** is compact: on phones it is a row (96px photo on the left), from `sm` up a small vertical card with a 16:9 photo; smaller type, thinner border, no shadow or hover-zoom. The whole card is still one link. Votes/comments/dates use the language switcher (`card.*` keys, `formatDate`).
- **Reports list:** tighter header and filter bar (2-column filters on phones), cards in a 1/2/3/4-column grid with smaller gaps, every visible word translated (English and Hindi).
- **StatusBadge** text is translated (`status.*` keys).
- **Report detail:** page width 896px (was 1152px), main column about 620px beside a 256px side column; smaller title, gallery capped at 256px tall, smaller thumbnails, thinner panels (`p-4`, no shadow). Detail page words are still English; they are translated in U3.
- Buttons are 40px high (was 44px) and form fields 40px (was 44px).
- Tests: 192 frontend (185 + 7 new in `Home.test.tsx`: live numbers, stats failure keeps dashes, newest reports and link, empty state, category chips, visitor vs logged-in buttons, Hindi text and Indian number grouping). Two `App.test.tsx` tests needed their fake server to answer the Home page's requests. `tsc`, `oxlint`, build clean.
- Chromium (light and dark, 360/390/768/1280 px, Home, Reports, Map, New report, Account, Report detail): no sideways scrolling, no page errors; screenshots reviewed.
- Backend: unchanged in U2.
