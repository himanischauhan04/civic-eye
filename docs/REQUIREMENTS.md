# CivicEye: Requirements (v0.1)

Status: approved 2026-12-27. Change this file whenever a decision changes, and note the change in `DEVELOPMENT_LOG.md`.

## 1. Purpose

CivicEye is a community-powered civic issue reporting and tracking platform. Citizens report local problems (potholes, garbage, broken streetlights, water leakage, waterlogging, road damage), other citizens confirm them, and moderators and administrators manage the official status until the problem is resolved.

Success means three things:
1. A citizen can report a problem in under two minutes from a phone.
2. Anyone can see what has been reported nearby and what is being done.
3. The official status always reflects a decision made by an authorised person, never a vote count.

## 2. Roles

| Role | Who | Can do |
|---|---|---|
| Visitor | Not logged in | Browse public reports and the map, open report details, register, log in |
| Citizen | Registered user (default) | Everything a visitor can, plus: submit reports with photos, edit or delete own report while it is PENDING, verify other people's reports, comment, follow reports, receive notifications, manage own profile |
| Moderator | Trusted user, promoted by an admin | Everything a citizen can, plus: change official status, reject with a reason, hide comments, use the moderation queue, review duplicate candidates, view analytics |
| Admin | Platform owner | Everything a moderator can, plus: manage categories, manage users and roles, reopen RESOLVED or REJECTED reports |

Roles are cumulative: admin includes moderator, and moderator includes citizen. The role is stored on the user record and enforced on the server for every request. The frontend only hides buttons for convenience.

## 3. MVP (version 1.0)

Only these features are in the first public release. Everything else waits.

1. Registration and login
2. Submit a report with 1 to 5 photos and a map location
3. Public list of reports
4. Interactive map with report markers
5. Filter by category and status
6. Report detail page
7. Official status tracking with a timeline
8. Basic admin dashboard and moderation (status changes, reject with reason)
9. Public deployment

## 4. After the MVP, in this order

1. Community verification ("still exists", "already fixed", "incorrect")
2. Comments and follow
3. Duplicate detection (candidates for moderator review, never auto-merged)
4. Analytics and hotspots
5. Notifications (in-app first, then email)
6. Hardening: rate limits, security review, end-to-end tests

## 5. Functional requirements

IDs are used in tests and commit messages, so keep them stable.

### Accounts
- FR-ACC-1: A visitor can register with an email, a display name and a password.
- FR-ACC-2: Email addresses are unique, ignoring upper and lower case.
- FR-ACC-3: Passwords are validated with Django's password validators and stored only as hashes.
- FR-ACC-4: A user can log in, stay logged in across page reloads, and log out.
- FR-ACC-5: A logged-in user can view and edit their display name.
- FR-ACC-6: A user's email address is never shown to other users.

### Reports
- FR-REP-1: A citizen can submit a report with title, description, category, a map location and 1 to 5 photos.
- FR-REP-2: A new report always starts as PENDING, and the first status history entry is created with it.
- FR-REP-3: The owner can edit the title, description, category and address, or delete the report, only while it is PENDING.
- FR-REP-4: Anyone can list reports with pagination, filter by category and status, search by text, and sort by newest.
- FR-REP-5: Anyone can open a report and see its photos, location, status and status history.
- FR-REP-6: A logged-in user can list only their own reports.
- FR-REP-7: Reports in REJECTED status are visible only to the owner, moderators and admins.

### Map and location
- FR-MAP-1: The map shows markers for reports inside the visible area, with category and status filters.
- FR-MAP-2: A user can choose a report location by clicking the map or by using browser geolocation (only after granting permission).
- FR-MAP-3: A user can find reports near a point within a chosen radius, sorted by distance.
- FR-MAP-4: The server rejects coordinates outside valid ranges (latitude -90 to 90, longitude -180 to 180).

### Status workflow
- FR-STA-1: Only moderators and admins can change a report's official status.
- FR-STA-2: Every status change creates an append-only history record with who, when, old status, new status and an optional note.
- FR-STA-3: Rejecting a report requires a reason. Reopening a closed report requires a note.
- FR-STA-4: Only the transitions in section 6 are allowed.

### Verification (post-MVP)
- FR-VER-1: A logged-in user can mark someone else's report as STILL_EXISTS, ALREADY_FIXED or INCORRECT.
- FR-VER-2: Each user has at most one verification per report, and can change or withdraw it.
- FR-VER-3: Verification never changes the official status. Moderators see verification counts as evidence.

### Comments and follows (post-MVP)
- FR-COM-1: A logged-in user can comment on a report. Moderators can hide a comment.
- FR-FOL-1: A user can follow and unfollow a report. The reporter follows their own report automatically.

### Duplicates (post-MVP)
- FR-DUP-1: The system suggests nearby reports of a similar category and text as duplicate candidates.
- FR-DUP-2: Only a moderator can confirm or dismiss a candidate. Nothing is merged automatically.

### Notifications (post-MVP)
- FR-NOT-1: A user is notified when the status of a report they own or follow changes.
- FR-NOT-2: A user can list, read and mark notifications as read.

### Administration and analytics
- FR-ADM-1: Admins can manage categories and user roles.
- FR-ADM-2: Moderators and admins see totals, reports by status and category, trends, and hotspots computed from real data.

## 6. Business rules

**Status lifecycle**

```
PENDING -> UNDER_REVIEW -> ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED
```

| From | Allowed next status | Who |
|---|---|---|
| PENDING | UNDER_REVIEW, REJECTED | moderator, admin |
| UNDER_REVIEW | ACKNOWLEDGED, REJECTED | moderator, admin |
| ACKNOWLEDGED | IN_PROGRESS, REJECTED | moderator, admin |
| IN_PROGRESS | RESOLVED, REJECTED | moderator, admin |
| RESOLVED | IN_PROGRESS (reopen, note required) | admin |
| REJECTED | UNDER_REVIEW (reopen, note required) | admin |

Anything not in the table is invalid and returns an error.

**Other rules**
- BR-1: Community verification is evidence. It never moves a report to RESOLVED.
- BR-2: A user cannot verify their own report.
- BR-3: Duplicates are never merged without a moderator decision.
- BR-4: Public pages show only the reporter's display name. No email, phone number or exact account details.
- BR-5: A report must have at least one photo and valid coordinates.
- BR-6: Counters such as verification totals are computed from rows, not stored, so they cannot drift.
- BR-7: Deleting an account deactivates and anonymises it. Reports remain, so the public record is stable.

## 7. Non-functional requirements

- **Security:** server-side permission checks on every endpoint; refresh tokens stored only in an HttpOnly cookie; secrets only in environment variables; HTTPS in production; uploaded files validated by content, not by extension.
- **Uploads:** JPEG, PNG or WebP; at most 5 photos per report; at most 5 MB per photo; images re-encoded on the server so embedded metadata (including camera GPS) is removed; files saved under random names.
- **Rate limits (initial values):** 10 new reports per user per day; 10 login or register attempts per minute per IP; 100 anonymous reads per minute per IP.
- **Performance targets:** the list and map endpoints respond in under 500 ms at the 95th percentile with 10,000 reports; the map endpoint returns at most 500 markers per request.
- **Accessibility:** forms have labels, keyboard navigation works, colour is never the only way to show status.
- **Responsive:** usable on a 360 px wide phone and on desktop.
- **Privacy:** photos may show faces and number plates, so the report form warns users, and moderators can reject reports for that reason.
- **Maintainability:** business logic lives in service functions, not in views; every feature ships with tests; the API contract is updated in the same change as the API.

## 8. Out of scope for now

Native mobile apps, real-time WebSockets, AI image classification, anonymous reporting, integration with municipal systems, multiple languages, payments.

## 9. Decisions (approved 2026-12-27)

All six defaults below were accepted without changes.

| # | Decision | Default | Alternative and trade-off |
|---|---|---|---|
| D1 | Who can see PENDING reports? | Everyone (REJECTED is hidden) | Hide PENDING until a moderator reviews it. Safer against spam, but nothing shows on the map until someone is available to review it. |
| D2 | Photos required? | At least 1 | Optional. More reports, but harder to verify. |
| D3 | Can the reporter verify their own report? | No | Yes. It is not independent evidence, so I'd keep this off. |
| D4 | Login identifier | Email address | Username. Email is simpler for users and avoids a second unique name. |
| D5 | Who can reopen closed reports? | Admin only | Moderators too. Fewer people able to undo a decision is safer at the start. |
| D6 | Anonymous reporting | Not in MVP | Add later with care, because anonymity must not leak through other fields. |
