# CivicEye: API Contract (v0.1)

This is the agreement between the Django backend and the React frontend. Change this file in the same commit as the API. The "Step" column says when each endpoint is built (see `DEVELOPMENT_LOG.md`).

## 1. Conventions

- Base path: `/api/`. In development the Vite dev server proxies `/api` to Django, so the browser sees one origin.
- Format: JSON with `snake_case` keys. Exceptions: file uploads use `multipart/form-data`.
- Timestamps: ISO 8601 in UTC, for example `2026-12-27T09:30:00Z`.
- Authentication header: `Authorization: Bearer <access_token>`.
- IDs: integers.
- Coordinates: `latitude` and `longitude` as decimal numbers in degrees (WGS 84).
- Distances: metres.

**Pagination** (list endpoints):

```json
{ "count": 134, "next": "http://host/api/reports/?page=2", "previous": null, "results": [ ... ] }
```

Query parameters: `page` (default 1) and `page_size` (default 20, maximum 100).

**Errors**

| Status | Meaning | Body |
|---|---|---|
| 400 | Validation failed | `{"title": ["This field is required."], "images": ["At most 5 images."]}` |
| 401 | Not logged in or token expired | `{"detail": "Authentication credentials were not provided."}` |
| 403 | Logged in but not allowed | `{"detail": "You do not have permission to perform this action."}` |
| 404 | Not found, or not visible to you | `{"detail": "Not found."}` |
| 429 | Rate limit | `{"detail": "Request was throttled. Expected available in 30 seconds."}` |

A report you are not allowed to see returns 404, not 403, so its existence is not revealed.

## 2. Authentication model

- **Access token:** a JWT valid for 15 minutes, returned in the JSON body. The frontend keeps it in memory only (never `localStorage`).
- **Refresh token:** valid for 7 days, sent only in an `HttpOnly` cookie named `refresh_token`, with `Path=/api/auth/`, `SameSite=Lax`, and `Secure` in production. JavaScript cannot read it.
- **Rotation:** every refresh issues a new refresh token and invalidates the old one. Logout invalidates it too.
- **CSRF:** the refresh and logout endpoints use the cookie, so they are protected with Django's CSRF token (`csrftoken` cookie plus `X-CSRFToken` header).
- **Page reload:** the frontend calls `POST /api/auth/refresh/` on startup to get a new access token if the cookie exists.
- **Deployment rule:** the cookie only works reliably when the frontend and API are on the same site, for example `civiceye.example` and `api.civiceye.example`, or behind one proxy. Different registrable domains (for example a `vercel.app` frontend and a `onrender.com` API) can be blocked by browsers as third-party cookies. We choose hosting with this in mind.

## 3. Enumerations

These are the only valid values. The frontend mirrors them in `types/`. Values are sent exactly as written, in upper or lower case as shown.

| Name | Values |
|---|---|
| Report status | `PENDING`, `UNDER_REVIEW`, `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED` |
| User role | `citizen`, `moderator`, `admin` |
| Vote kind | `STILL_EXISTS`, `ALREADY_FIXED`, `INCORRECT` |
| Notification kind | `STATUS_CHANGED`, `NEW_VERIFICATION`, `NEW_COMMENT`, `REPORT_RESOLVED` |
| Duplicate action | `confirm`, `dismiss` |

Allowed status transitions are defined in `REQUIREMENTS.md` section 6.

## 4. Objects

**User** (own profile)

```json
{ "id": 7, "email": "asha@example.com", "display_name": "Asha", "role": "citizen", "date_joined": "2026-12-27T09:30:00Z" }
```

**PublicUser** (shown to others, never contains email)

```json
{ "id": 7, "display_name": "Asha" }
```

**Category**

```json
{ "id": 1, "name": "Pothole", "slug": "pothole", "icon": "construction" }
```

**Report** (list item)

```json
{
  "id": 12, "title": "Pothole near college gate", "category": { "id": 1, "name": "Pothole", "slug": "pothole", "icon": "construction" },
  "status": "PENDING", "latitude": 15.4909, "longitude": 73.8278, "address": "NIT Goa Road",
  "thumbnail": "https://.../reports/2026/12/ab12.jpg", "reporter": { "id": 7, "display_name": "Asha" },
  "created_at": "2026-12-27T09:30:00Z",
  "vote_counts": { "STILL_EXISTS": 4, "ALREADY_FIXED": 1, "INCORRECT": 0 }, "comments_count": 3
}
```

**Report** (detail) adds: `description`, `images` (list of `{ "id", "url", "position" }`), `updated_at`, `resolved_at`, `history` (list of status history items), and `permissions` (`{ "can_edit": true, "can_delete": true, "can_change_status": false }` computed for the current user, so the frontend does not guess), and `community` (see below).

`community`, computed for the current user: `{ "can_vote": true, "can_comment": true, "can_follow": true, "my_vote": null or a vote object, "is_following": false, "followers_count": 3 }`. `can_vote` is false for the reporter, logged-out visitors and Rejected reports; `can_comment` is false for logged-out visitors and Rejected reports.

**StatusHistoryItem**

```json
{ "old_status": "PENDING", "new_status": "UNDER_REVIEW", "changed_by": { "id": 2, "display_name": "Mod Ravi" }, "note": "", "changed_at": "2026-12-27T10:00:00Z" }
```

## 5. Endpoints

Access: **P** public, **U** any logged-in user, **O** owner, **M** moderator or admin, **A** admin.

### Auth (Step 3)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/auth/csrf/` | P | Returns 204 and sets the `csrftoken` cookie. Call it before refresh or logout if the cookie is missing. |
| POST | `/api/auth/register/` | P | Body: `email`, `display_name`, `password`. Returns 201 `{ "email", "detail" }` and emails a 6-digit code. **No login yet**: the account stays locked until the code is entered. `role` is ignored (always `citizen`). An address that signed up before but never verified may sign up again (the old attempt is replaced). A verified address returns 400 `email`. Inside the 60 s pause between codes: 429 `{detail, retry_after}`. If the email cannot be sent: 503. |
| POST | `/api/auth/verify-email/` | P | Body: `email`, `code` (exactly 6 digits, else 400 `code`). Right code: 200 with the same body as login (`access`, `user`) and the refresh cookie. Wrong, expired, used, unknown address or already verified: all the same 400 `{"detail": "That code is wrong or has expired. Ask for a new one."}`. |
| POST | `/api/auth/resend-code/` | P | Body: `email`. Always 200 `{detail}`, whether or not the address exists or needs a code (it cannot be used to find accounts). A new code kills older ones. |
| POST | `/api/auth/forgot-password/` | P | Body: `email`. Always 200 `{detail}`. Only a verified, active account is actually emailed a reset code. |
| POST | `/api/auth/reset-password/` | P | Body: `email`, `code`, `new_password`. 200 `{detail}` and every existing login of that account is ended (the person must log in again). Bad code: the generic 400 above. Weak password: 400 `{new_password: [...]}` and the code is **not** used up. |
| POST | `/api/auth/login/` | P | Body: `email`, `password`. Returns 200 `{ "access": "...", "user": User }` and sets the refresh cookie. Wrong email or password returns 401 `{"detail": "Invalid email or password."}` (the same message for both). Right password but email not verified: 403 `{"detail", "code": "email_not_verified", "email"}`. |
| POST | `/api/auth/refresh/` | cookie | Needs the `X-CSRFToken` header. Returns `{ "access": "..." }` and a rotated cookie. No cookie, or an invalid, expired, blacklisted or deactivated-user token returns 401 (and clears the cookie). Missing CSRF header returns 403. |
| POST | `/api/auth/logout/` | cookie | Needs the `X-CSRFToken` header. Invalidates the refresh token and clears the cookie. Returns 204, also when there was no cookie. |
| GET | `/api/auth/me/` | U | Returns User. |
| PATCH | `/api/auth/me/` | U | Body: `display_name`. Returns User. Other fields (`email`, `role`) are ignored. |

Email codes: 6 digits, valid 10 minutes, usable once, dead after 5 wrong guesses, at least 60 seconds between codes, at most 5 codes per hour per account and purpose (sign-up and reset count separately); asking for codes (register, resend, forgot) is also limited to 20 per hour per IP. Register, login, verify, resend, forgot and reset: 10 per minute per IP; refresh and logout 60 per minute per IP; anonymous requests to other endpoints 100 per minute per IP. Exceeding returns 429.

### Categories (Step 4)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/categories/` | P | Active categories, ordered by `sort_order`. Not paginated. |
| GET | `/api/stats/` | P | Public numbers for the home page: `{ "filed": 33, "pending": 33, "resolved": 0, "by_category": { "pothole": 24, "garbage": 5 } }`. `filed` counts every report except Rejected (so the same for every visitor); `resolved` is Resolved; `pending` is `filed - resolved`; `by_category` counts public reports per category slug (categories with none are left out). Two database queries; `Cache-Control: public, max-age=60`. |
| POST | `/api/contact/` | P | Contact & Support form. Body: `{ name (1-100), email, topic (support \| bug \| feedback \| other), message (10-2000), website (hidden spam trap, must be empty) }`. `201 { detail }` and the message is emailed to `SUPPORT_EMAIL` with Reply-To set to the sender. `400` field errors. `429` after 5 messages an hour per IP. `503` if `SUPPORT_EMAIL` is not set or the mail could not be sent. A filled `website` field answers `201` but sends nothing. |

### Reports (Step 4)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/reports/` | P | Paginated list. Filters below. |
| POST | `/api/reports/` | U | `multipart/form-data`: `title` (max 120), `description` (10 to 2000 characters), `category` (slug of an active category), `latitude` (-90 to 90), `longitude` (-180 to 180), `address` (optional, max 255), `images` (1 to 5 files, repeat the `images` field once per file). Returns 201 with the detail object. At most 10 new reports per user per 24 hours, otherwise 429 with a `Retry-After` header. |
| GET | `/api/reports/{id}/` | P | Detail. REJECTED reports are visible only to the owner and moderators. |
| PATCH | `/api/reports/{id}/` | O | JSON. Text fields only: `title`, `description`, `category` (slug), `address`. Only while PENDING (otherwise 403). Any other field (`status`, `latitude`, `longitude`, `images`, ...) returns 400 with `"This field cannot be edited."`. |
| DELETE | `/api/reports/{id}/` | O | Only while PENDING. Returns 204. |
| POST | `/api/reports/{id}/images/` | O | Multipart, one or more `images` files. Adds photos to the report. Only the reporter, only while PENDING (otherwise 403). A report keeps 1 to 5 photos: if the new total would pass 5, nothing is added and the answer is 400 under `images` ("...you can add N more"). Every file goes through the same checks as at creation, and if any file is bad, none is added. Returns 201 and the whole updated report. |
| DELETE | `/api/reports/{id}/images/{image_id}/` | O | Removes one photo. Same who-and-when rule (403). The last photo cannot be removed (400, `detail`). A photo that is not on this report is 404. The remaining photos are renumbered from 0, so the first one is the thumbnail. The file is deleted from storage once the database change has committed. Returns 200 and the whole updated report. |

List filters: `category=<slug>`, `status=<STATUS>` (an unknown value returns 400), `search=<text>` (title and description), `ordering=-created_at` (default) or `created_at`, `mine=true` (U; 401 when not logged in), `following=true` (U, post-MVP).

**Photos.** JPEG, PNG or WebP only, judged by the file's real content (not its name or declared type). At most 5 MB each. Each photo is re-encoded by the server: EXIF data (including GPS position) is removed, the image is rotated upright, resized so the longest side is at most 2560 px, and stored under a random file name. `images[].url` and `thumbnail` are absolute URLs; `thumbnail` is the first photo (`position` 0). Image validation errors are returned under `images` as a list of messages.

### Map and nearby (Step 5)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/reports/map/` | P | Lightweight markers. Params: `bbox=minLng,minLat,maxLng,maxLat` (required), `category`, `status`. Returns `{ "count": n, "truncated": false, "results": [ { "id", "title", "latitude", "longitude", "category": "pothole", "status": "PENDING" } ] }`. At most 500 results. If more exist, `truncated` is true and the frontend asks the user to zoom in. |
| GET | `/api/reports/map/extent/` | P | Where the map should open. Params: `category`, `status`. Returns `{ "count": n, "bbox": [west, south, east, north] }`, or `"bbox": null` when nothing matches. The box is built from the newest 200 matching reports, using the 10th to 90th percentile so one far-away report cannot stretch it (with fewer than 10 reports it simply covers all of them), plus a margin and a minimum size of about 1 km. `count` is the number of all matching reports. |
| GET | `/api/reports/nearby/` | P | Params: `lat`, `lng` (required), `radius` in metres (default 1000, maximum 20000), plus `category` and `status`. Same objects as the list, with an extra `distance_m`, sorted by distance, paginated. |

Rules:
- `bbox` must be four numbers in this order: west (min longitude), south (min latitude), east (max longitude), north (max latitude). Longitudes -180 to 180, latitudes -90 to 90, and min must be smaller than max. A box that crosses the 180th meridian is not supported (the frontend clamps to -180..180).
- Both endpoints apply the same visibility rules as the list (`REJECTED` reports only for the owner and moderators) and accept `category` and `status` (an unknown value returns 400).
- `radius` is in metres, 1 to 20000 (default 1000). Distances are measured on the WGS84 spheroid, so 0.009 degrees of latitude near the equator is about 995 m.
- `distance_m` is a whole number of metres.
- Missing, non-numeric, infinite or out-of-range parameters return 400 with the parameter name as the key.
- Map and nearby requests have their own higher rate limit (300 per minute per IP for anonymous visitors) because panning a map sends many requests.

### Status workflow (Step 6)

```
Pending -> Under review -> Acknowledged -> In progress -> Resolved
Rejected can be chosen from Pending, Under review, Acknowledged or In progress.
Resolved and Rejected can only be reopened by an admin, back to Under review.
```

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/reports/{id}/status/` | M (A for reopening) | JSON `{ "status": "UNDER_REVIEW", "note": "optional text, at most 500 characters" }`. Returns 200 and the whole updated report. |

- Moderators move a report one step forward or reject it. Skipping steps, going backwards or "moving" to the same status returns 400 `{"status": ["A report that is Under review cannot move to Resolved. Allowed: Acknowledged or Rejected."]}`.
- A `note` is required when rejecting and when reopening (400 `{"note": [...]}` if empty). The note is stored in the public history. Otherwise it is optional.
- A moderator trying to reopen a Resolved or Rejected report gets 403 ("Only an admin can reopen..."). A citizen, the owner included, gets 403. Someone who cannot see the report gets 404.
- Every change adds a row to `history` (old status, new status, who, note, when). `resolved_at` is set when the report becomes Resolved and cleared when it is reopened.
- Two moderators acting at once are handled one after the other. The second one is judged against the status the first one left.
- The report's `permissions` now also contains `allowed_next_statuses`, a list such as `["UNDER_REVIEW", "REJECTED"]` (empty if the caller may make no move). `can_change_status` is true only when that list is not empty. The frontend should show its choices from this list and never work out the rules itself.

### Moderation queue (Step 6)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/moderation/reports/` | M | Every report, including rejected ones, same objects as the report list. Oldest first by default (so the longest-waiting comes first). Params: `status`, `category`, `search` (title, description, address), `ordering` (`created_at`, `-created_at`, `updated_at`, `-updated_at`). Paginated. |
| GET | `/api/moderation/summary/` | M | `{ "total": 19, "by_status": { "PENDING": 18, "UNDER_REVIEW": 1, "ACKNOWLEDGED": 0, "IN_PROGRESS": 0, "RESOLVED": 0, "REJECTED": 0 }, "oldest_pending_at": "2026-12-29T09:30:00Z" }`. All six statuses are always present. `oldest_pending_at` is null when nothing is pending. |

### Admin dashboard and users (Step 6)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/admin/stats/` | A | Param `days` (1 to 90, default 30). Returns `total`, `by_status` (all six), `by_category` (every category, even with 0: `{slug, name, count}`), `days`, `per_day` (one `{date, count}` per day, oldest first, empty days included), `resolved_count`, `average_resolution_hours` (null if nothing is resolved yet) and `users` (`{total, citizen, moderator, admin}`). |
| GET | `/api/admin/users/` | A | Paginated. Each user: `id, email, display_name, role, is_active, date_joined, reports_count`. Params: `search` (email, display name), `role`, `ordering` (`date_joined`, `email`). |
| GET | `/api/admin/users/{id}/` | A | One user. |
| PATCH | `/api/admin/users/{id}/` | A | Body `{ "role": "moderator" }`. Only the role can be changed. An admin cannot change their own role (403), which also means there is always at least one admin. The new role applies at once, even to a login token issued before. |

- The first admin is made on the server with `createsuperuser`. Admins can then promote others here.
- Moderators can open the queue and the summary but not the admin endpoints (403).

### Votes and evidence photos (Step 8)

A vote is **evidence only**: it never changes a report's status. Moderators read the counts and decide.

| Method | Path | Access | Purpose |
|---|---|---|---|
| PUT | `/api/reports/{id}/vote/` | U | Sets or changes MY vote. Multipart or JSON: `kind` (`STILL_EXISTS`, `ALREADY_FIXED` or `INCORRECT`) and optional `images` (up to 3 files). Returns 200 and the vote `{ id, kind, user, images: [{id, url, position}], created_at, updated_at }`. |
| DELETE | `/api/reports/{id}/vote/` | U | Withdraws my vote and its photos. 204, also when there was none. |
| GET | `/api/reports/{id}/evidence/` | P | Paginated list of the votes that came with photos, newest first (same vote objects). |

- One vote per person per report (the database enforces it). Voting again changes the verdict.
- Photos sent with a vote are **added** (at most 3 in total, else 400 `{"images": [...]}`). If the new verdict is **different** from the old one, the old photos are removed first, because they were proof of the old claim. To remove photos and keep the verdict, withdraw and vote again.
- Photos follow the report photo rules: JPEG, PNG or WebP judged by content, at most 5 MB each, re-encoded (EXIF removed), random file names, deleted from storage after the database change commits. Any bad file refuses the whole request and nothing is saved.
- 403 if you are the reporter ("You cannot verify your own report.") or the report is Rejected. 401 if logged out. 404 if you cannot see the report. Votes are open on every other status, Resolved included.
- Limit: 60 votes (writes) per hour per person, 429 beyond that.

### Comments (Step 8)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/reports/{id}/comments/` | P | Paginated, oldest first. |
| POST | `/api/reports/{id}/comments/` | U | Multipart or JSON: `body` (1 to 1000 characters, trimmed) and optional `images` (up to 3). Returns 201 and the comment. The author starts following the report. |
| DELETE | `/api/comments/{id}/` | author | Deletes my own comment and its photo files. 204. Nobody else can delete (403), moderators hide instead. |
| POST | `/api/comments/{id}/hide/` | M | Hides a comment. Returns the comment. Repeating it changes nothing. |
| POST | `/api/comments/{id}/unhide/` | M | Restores it. |

Comment object:

```json
{ "id": 4, "author": { "id": 9, "display_name": "Ravi" }, "body": "Same problem here.", "is_hidden": false,
  "hidden_at": null, "hidden_by": null, "images": [], "created_at": "2026-12-30T09:00:00Z",
  "permissions": { "can_delete": false, "can_hide": true, "can_unhide": false } }
```

- A hidden comment reaches everyone except moderators and admins as `"is_hidden": true, "body": "", "images": [], "hidden_at": null, "hidden_by": null`. The frontend shows "Hidden by a moderator". Staff still see the text, the photos, and who hid it.
- Hidden comments are not counted in `comments_count`.
- 403 on a Rejected report. 404 if you cannot see the report. Limit: 30 comment writes per hour per person, 429 beyond that.

### Follow (Step 8)

| Method | Path | Access | Purpose |
|---|---|---|---|
| PUT | `/api/reports/{id}/follow/` | U | Follow. Returns `{ "is_following": true, "followers_count": 3 }`. Safe to repeat. |
| DELETE | `/api/reports/{id}/follow/` | U | Unfollow. Same answer shape. Safe to repeat. |
| GET | `/api/reports/?following=true` | U | The reports I follow (401 when logged out). |

- You follow your own report from the moment you create it, and any report you comment on. Following needs only a visible report (a Rejected one included). Notifications for followers arrive in Step 11.
- Limit: 60 follow writes per hour per person.

### Duplicates (Step 9)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/reports/{id}/duplicates/` | M | Candidates with `distance_m`, `score` and the matching signals. |
| POST | `/api/duplicates/{id}/resolve/` | M | Body: `{ "action": "confirm" \| "dismiss", "note": "" }`. |

### Analytics (Step 10)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/analytics/trends/` | M | Reports per week or month. Params: `interval`, `from`, `to`. |
| GET | `/api/analytics/hotspots/` | M | Grid cells with unresolved counts. Params: `cell_size_m`, `category`, `from`, `to`. |

### Notifications (Step 11)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/notifications/` | U | Own notifications, newest first, paginated. `unread=true` filters. |
| GET | `/api/notifications/unread-count/` | U | `{ "count": 3 }` |
| POST | `/api/notifications/{id}/read/` | U | Marks one as read. |
| POST | `/api/notifications/read-all/` | U | Marks all as read. |

## 6. Rules the frontend can rely on

- A report always has at least one image in responses.
- `permissions` on a report detail is the source of truth for showing edit, delete and status buttons.
- A status change returns the whole updated report so the UI can refresh in one step.
- All list endpoints are paginated except `/api/categories/` and `/api/reports/map/`.
