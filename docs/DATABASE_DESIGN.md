# CivicEye: Database Design (v0.1)

Database: PostgreSQL with the PostGIS extension. Models are written with Django and GeoDjango. This document is the source of truth for the models. Update it in the same change as any migration.

## 1. Entity-relationship diagram

```mermaid
erDiagram
    USER ||--o{ REPORT : submits
    CATEGORY ||--o{ REPORT : classifies
    REPORT ||--|{ REPORT_IMAGE : has
    REPORT ||--o{ VERIFICATION : receives
    USER ||--o{ VERIFICATION : casts
    REPORT ||--o{ COMMENT : has
    USER ||--o{ COMMENT : writes
    REPORT ||--|{ STATUS_HISTORY : records
    USER ||--o{ STATUS_HISTORY : changes
    USER ||--o{ FOLLOW : makes
    REPORT ||--o{ FOLLOW : has
    USER ||--o{ NOTIFICATION : receives
    REPORT ||--o{ NOTIFICATION : triggers

    USER {
        bigint id PK
        string email UK
        string display_name
        string role
        boolean is_active
        datetime date_joined
    }
    CATEGORY {
        bigint id PK
        string name UK
        string slug UK
        boolean is_active
    }
    REPORT {
        bigint id PK
        string title
        text description
        bigint category_id FK
        bigint reporter_id FK
        point location
        string address
        string status
        datetime created_at
        datetime updated_at
        datetime resolved_at
    }
    REPORT_IMAGE {
        bigint id PK
        bigint report_id FK
        string image
        int position
    }
    VERIFICATION {
        bigint id PK
        bigint report_id FK
        bigint user_id FK
        string verification_type
    }
    COMMENT {
        bigint id PK
        bigint report_id FK
        bigint author_id FK
        text text
        boolean is_hidden
    }
    STATUS_HISTORY {
        bigint id PK
        bigint report_id FK
        string old_status
        string new_status
        bigint changed_by_id FK
        text note
        datetime changed_at
    }
    FOLLOW {
        bigint id PK
        bigint user_id FK
        bigint report_id FK
    }
    NOTIFICATION {
        bigint id PK
        bigint recipient_id FK
        bigint report_id FK
        string kind
        boolean is_read
    }
```

## 2. Tables

Types are Django field types. All tables have an integer primary key `id` (BigAutoField).

### 2.1 `users.User` (custom user model, created before the first migration)

| Field | Type | Notes |
|---|---|---|
| email | EmailField | Login identifier. Unique. Always stored in lowercase. |
| display_name | CharField(50) | Shown publicly. |
| role | CharField(20) | `citizen` (default), `moderator`, `admin`. |
| password | (from AbstractBaseUser) | Hash only. |
| is_active | BooleanField | False = deactivated account. |
| is_staff | BooleanField | Lets admins into Django's admin site. |
| date_joined | DateTimeField | |

Constraints: `unique=True` on `email`. Django requires the `USERNAME_FIELD` to be unique (check auth.E003), so we keep the email fully lowercased in the manager and in `save()`, and the lookup used at login is also case-insensitive. `USERNAME_FIELD = "email"`, with a custom manager.

### 2.2 `reports.Category`

| Field | Type | Notes |
|---|---|---|
| name | CharField(50) | Unique. |
| slug | SlugField | Unique. This is what the API and URLs use. |
| description | TextField | Blank allowed. |
| icon | CharField(30) | Name of a Lucide icon, for the frontend. |
| is_active | BooleanField | Inactive categories are hidden from the form but old reports keep them. |
| sort_order | PositiveSmallIntegerField | Display order. |

Initial rows: Pothole, Garbage, Water leakage, Broken streetlight, Road damage, Waterlogging, Other.

### 2.3 `reports.Report`

| Field | Type | Notes |
|---|---|---|
| title | CharField(120) | |
| description | TextField | 10 to 2000 characters (validated in the serializer). |
| category | FK to Category | `on_delete=PROTECT`. |
| reporter | FK to User | `on_delete=PROTECT`. Accounts are deactivated, not deleted. |
| location | PointField(geography=True, srid=4326) | `Point(longitude, latitude)`. **Longitude first.** |
| address | CharField(255) | Blank allowed. Filled from reverse geocoding or typed by the user. |
| status | CharField(20) | `PENDING` (default), `UNDER_REVIEW`, `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`. |
| created_at | DateTimeField | auto_now_add. |
| updated_at | DateTimeField | auto_now. |
| resolved_at | DateTimeField | Null until the status becomes RESOLVED. Cleared if reopened. |

Indexes:
- GiST spatial index on `location` (Django creates this by default for geometry fields).
- `(status, -created_at)` for the public list.
- `(category, status)` for filters.
- `(reporter, -created_at)` for "my reports".

Constraint: `CheckConstraint` so `status` is always one of the six values.

### 2.4 `reports.ReportImage`

| Field | Type | Notes |
|---|---|---|
| report | FK to Report | `on_delete=CASCADE`. |
| image | ImageField | `upload_to="reports/%Y/%m/"`, random file name. |
| position | PositiveSmallIntegerField | 0 to 4. |
| uploaded_at | DateTimeField | auto_now_add. |

Constraint: unique `(report, position)`. The limit of 5 images is enforced in the service, since a database constraint cannot easily count rows.

### 2.5 `reports.StatusHistory` (append-only)

| Field | Type | Notes |
|---|---|---|
| report | FK to Report | `on_delete=CASCADE`. |
| old_status | CharField(20) | Blank for the first entry. |
| new_status | CharField(20) | |
| changed_by | FK to User | `null=True`, `on_delete=SET_NULL`. |
| note | TextField | Blank allowed. Required for rejection and reopening (checked in the service). |
| changed_at | DateTimeField | auto_now_add. |

Index: `(report, changed_at)`. Rows are never updated or deleted in normal operation. The current status on `Report` is a copy of the latest row, and both are always written in one database transaction.

### 2.6 `verification.Verification` (post-MVP)

| Field | Type | Notes |
|---|---|---|
| report | FK to Report | `on_delete=CASCADE`. |
| user | FK to User | `on_delete=CASCADE`. |
| verification_type | CharField(20) | `STILL_EXISTS`, `ALREADY_FIXED`, `INCORRECT`. |
| created_at, updated_at | DateTimeField | |

Constraint: `UniqueConstraint(report, user)`. This is what makes "one vote per user per report" a guarantee, even if two requests arrive at the same moment. Verification totals are computed with aggregation queries and are not stored on `Report`.

### 2.7 `reports.Comment` (post-MVP)

| Field | Type | Notes |
|---|---|---|
| report | FK to Report | `on_delete=CASCADE`. |
| author | FK to User | `on_delete=PROTECT`. |
| text | TextField | 1 to 1000 characters. |
| is_hidden | BooleanField | Moderators hide instead of deleting. |
| created_at | DateTimeField | |

Index: `(report, created_at)`.

### 2.8 `reports.Follow` (post-MVP)

| Field | Type | Notes |
|---|---|---|
| user | FK to User | `on_delete=CASCADE`. |
| report | FK to Report | `on_delete=CASCADE`. |
| created_at | DateTimeField | |

Constraint: `UniqueConstraint(user, report)`.

### 2.9 `notifications.Notification` (post-MVP)

| Field | Type | Notes |
|---|---|---|
| recipient | FK to User | `on_delete=CASCADE`. |
| report | FK to Report | `null=True`, `on_delete=CASCADE`. |
| kind | CharField(30) | `STATUS_CHANGED`, `NEW_VERIFICATION`, `NEW_COMMENT`, `REPORT_RESOLVED`. |
| message | CharField(255) | |
| is_read | BooleanField | Default False. |
| created_at | DateTimeField | |

Index: `(recipient, is_read, -created_at)`.

### 2.10 Planned for Step 9, not created yet: `DuplicateCandidate`

Fields: `report`, `candidate` (both FK to Report), `distance_m`, `text_score`, `score`, `status` (`PENDING`, `CONFIRMED`, `DISMISSED`), `reviewed_by`, `reviewed_at`. Constraint: unique `(report, candidate)` with `report_id < candidate_id` so the same pair is not stored twice. What "confirmed" does to the second report will be decided in Step 9.

## 3. Design decisions and why

1. **Custom user model first.** Django cannot change `AUTH_USER_MODEL` cleanly after the first migration.
2. **`geography=True`.** Distances are in metres on the Earth's surface, so "within 300 m" works directly. The cost is that geography has fewer functions than flat geometry, which we do not need for the MVP.
3. **Longitude first.** `Point(x, y)` means `Point(longitude, latitude)`. Maps and people say latitude first. Swapping them puts a point in the wrong place, so a test checks this explicitly.
4. **API exposes `latitude` and `longitude`** as separate numbers. The serializer converts them to and from the `Point`.
5. **Status history is append-only,** so the audit trail cannot be rewritten by accident.
6. **Counts are computed.** A stored counter that is updated with `count + 1` can drift when two requests arrive together. Aggregation over unique rows cannot.
7. **`PROTECT` on users and categories.** Deleting either would silently destroy public history, so the database refuses. Accounts are deactivated.
8. **Integer IDs.** They are simple and fast. Reports are public anyway, so guessable IDs reveal nothing private.
9. **PostGIS from day one,** using a PostGIS Docker image. The database behaves like ordinary PostgreSQL until we add the location field, and it avoids changing the database engine later.

## 4. Migration rules

- Never edit a migration that has been applied or committed. Add a new one.
- One logical change per migration, with a clear name.
- Seed categories in a data migration, so every environment has them.
