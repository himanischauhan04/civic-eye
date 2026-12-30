# CivicEye

A community-powered civic issue reporting and tracking platform. Citizens report problems such as potholes, garbage and broken streetlights, the community confirms them, and moderators manage the official status until they are resolved.

**Status:** in development. Accounts work (register, log in, log out, profile). Reporting is next.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, Leaflet
- Backend: Python, Django, Django REST Framework, Simple JWT, GeoDjango
- Database: PostgreSQL with PostGIS
- Tools: Docker, Git and GitHub

## Documentation

- [Requirements](docs/REQUIREMENTS.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API contract](docs/API_CONTRACT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Development log](docs/DEVELOPMENT_LOG.md)
- [Deployment](docs/DEPLOYMENT.md)

## Running the project

You need Docker Desktop, Node.js 22 and Git.

1. Copy `.env.example` to `.env` and fill in real values (the real `.env` is never committed).
2. Backend and database, in one terminal:
   ```
   docker compose up -d db
   docker compose run --rm backend python manage.py migrate
   docker compose up
   ```
3. Frontend, in a second terminal:
   ```
   cd frontend
   npm install
   npm run dev
   ```
4. Open http://localhost:5173. The API health check is http://localhost:8000/api/health/ and the Django admin is http://localhost:8000/admin/.

Tests:

```
docker compose run --rm backend pytest
cd frontend && npm test
```
