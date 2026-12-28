# CivicEye: Architecture (v0.1)

## 1. Big picture

```
Browser (React SPA, TypeScript, Leaflet)
        |  JSON over HTTPS, Bearer access token + HttpOnly refresh cookie
        v
Django + Django REST Framework (backend/)
        |  Django ORM + GeoDjango
        v
PostgreSQL + PostGIS          Image storage (local media in development, Cloudinary or S3 in production)
```

- **Frontend** shows the map, reports, forms and dashboards. It holds no business rules that the server does not also enforce.
- **Backend** owns users, permissions, validation, the status workflow, duplicate detection and verification.
- **Database** stores everything, including coordinates, and answers spatial questions such as "within 300 m".

## 2. Repository layout

```
civic-eye/
  backend/        Django project (config/) and apps: users, reports, verification, notifications, analytics
  frontend/       React + Vite + TypeScript
  docs/           this documentation
  docker-compose.yml
  .env.example
```

## 3. Backend layering

Request flow: `URL -> view/viewset -> serializer (validate) -> service function (business rules, in a transaction) -> model/ORM`.

| Layer | File | Responsibility |
|---|---|---|
| Models | `models.py` | Tables, constraints, indexes |
| Serializers | `serializers.py` | Validate input and shape output |
| Views | `views.py` | HTTP only: parse, call a service, return a response |
| Permissions | `permissions.py` | Who may do what, including object-level checks |
| Services | `services.py` | Business logic: create report, change status, verify |
| Selectors | `selectors.py` | Read-side queries such as nearby and map |
| Tests | `tests/` | One test file per area, pytest + DRF `APIClient` |

Rule: views stay thin. If a rule must hold no matter how a change is made, it goes in a service.

## 4. Frontend layering

| Folder | Responsibility |
|---|---|
| `pages/` | One component per route, kept small |
| `components/` | Reusable UI pieces (`Navbar`, `Field`, `FormControls`, `PhotoPicker`, `ReportCard`, `StatusBadge`, `Pagination`, `ProtectedRoute`, `MapBase`, `LocationPicker`, `MiniMap`) |
| `lib/` | `reports.ts` (one function per reports endpoint, plus the filter-to-query-string builder), `format.ts` (dates, coordinates), `map.ts` (tile settings, bbox clamping, distance text, radius choices), `pins.ts` (CSS pins). `api.ts`: the only module that calls `fetch`. Holds the access token in memory, adds the Authorization header, refreshes once on a 401, and shares a single refresh between simultaneous requests. |
| `auth/` | `AuthProvider` (who is logged in, restored on startup through the refresh cookie), `context.ts` (`useAuth` hook) |
| `types/` | TypeScript types that mirror `API_CONTRACT.md`, plus the role ranking |
| `test/` | Test setup and helpers (a fake `fetch`) |

The filters on the reports list (search, category, status, sort, page) live in the address bar, so links, refresh and the Back button work. In development, Vite serves the app on `localhost:5173` and forwards `/api` and `/media` (uploaded photos) to Django on port 8000, so the browser sees one origin. Every map is built on `MapBase` (tiles, credit text, world limits). The map page watches the visible box with Leaflet's `moveend` event and asks `/api/reports/map/` only for that box; "near me" calls `/api/reports/nearby/`. The map's centre and zoom are only the starting view: after that Leaflet owns the view and components move it with `useMap().flyTo`. Route guards (`ProtectedRoute`) only decide what the screen shows; the real permission checks are in Django.

## 5. Decisions

| # | Decision | Reason |
|---|---|---|
| ADR-1 | Django REST Framework, not FastAPI | You know Django; the ecosystem covers auth, permissions, admin and GeoDjango. |
| ADR-2 | PostGIS from day one, run in Docker | GeoDjango needs GDAL and GEOS, which are painful to install natively on Windows. |
| ADR-3 | Access token in memory, refresh token in an HttpOnly cookie | Protects the long-lived credential from JavaScript (XSS). |
| ADR-4 | One site for the frontend and API in production | Cookies are unreliable across unrelated domains. |
| ADR-5 | Verification is evidence, never the official status | Only authorised people decide the status. |
| ADR-6 | Counts are computed, not stored | Avoids counters that drift under concurrent requests. |
| ADR-7 | Vite proxy in development | The browser sees one origin, so no CORS or cookie surprises. |
| ADR-8 | Redis and Celery only when needed | Added when email or background work genuinely requires them. |
