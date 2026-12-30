# Deploying CivicEye (free tier)

Four services, each doing one job:

| Part | Service | What it holds |
|---|---|---|
| Website (React) | **Vercel** | The built pages. It also forwards `/api/...` to the backend. |
| Backend (Django) | **Render** (Docker web service) | The API and the Django admin. |
| Database | **Neon** | Postgres with PostGIS. |
| Photos | **Cloudinary** | The uploaded photos. |

```
Browser --> Vercel (civiceye.vercel.app) --/api/*--> Render (Django) --> Neon (database)
                                                                  \--> Cloudinary (photos)
```

**Why the website forwards `/api`:** the browser then talks to ONE address. The login cookie stays `SameSite=Lax`
(safer than the cross-site setting), and no CORS is needed. It is the same setup as `npm run dev`, where Vite forwards
`/api` to Django.

Free-tier facts (checked on 2026-12-29, they can change, so look at each provider's pricing page):
- Render free web service: sleeps after 15 minutes without traffic; the first request afterwards takes about a minute.
  The disk is wiped on every deploy (that is why photos live on Cloudinary).
- Neon free: 1 GB per project; the database pauses after 5 minutes idle and wakes on the next request.
- Do NOT use Render's free Postgres (it expires after 30 days) and be aware Supabase pauses free projects after 7 days.

Button names below can differ slightly from what you see; the ideas are the same.

## Order of work

1. Neon (database) -> 2. Cloudinary (photos) -> 3. Render (backend) -> 4. Vercel (website) -> 5. Connect them
-> 6. Find `NUM_PROXIES` -> 7. Create the first admin -> 8. Smoke test.

Keep a private note (password manager, not git) for the values you collect.

## 0. Before you start
- Everything from Step 7a and 7b is committed and **pushed to GitHub** (you do the push).
- Sign in to Neon, Cloudinary, Render and Vercel (signing up with GitHub is easiest).
- Never paste secrets into a file in the repository. Secrets only go into the providers' dashboards.

## 1. Neon: the database
1. Create a project. Choose the region closest to your Render region (Singapore for both is a good choice for Goa).
2. Open "Connect" and copy the **connection string**. Turn **connection pooling OFF** so that the host name does not
   contain `-pooler` (the direct connection is the simplest for Django).
   It looks like `postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require`. This is your `DATABASE_URL`. It contains the
   password: treat it like one.
3. PostGIS: Django enables it itself when the first migration runs. If the first deploy fails with a message about
   `postgis`, open Neon's SQL editor and run `CREATE EXTENSION IF NOT EXISTS postgis;`, then redeploy.

## 2. Cloudinary: photos
1. Create a free account. In the dashboard find the **API environment variable** (it looks like
   `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`). This is your `CLOUDINARY_URL`.

## 3. Render: the backend
1. New > **Web Service** > connect your GitHub repository.
2. Settings:
   - Language: **Docker**
   - Root directory: `backend`
   - Dockerfile path: `./Dockerfile.prod`
   - Instance type: **Free**
   - Health check path: `/api/health/`
3. Environment variables (names are listed in `backend/.env.production.example`):

| Name | Value |
|---|---|
| `DJANGO_SECRET_KEY` | a new long random string (generate one with `python -c "import secrets; print(secrets.token_urlsafe(60))"`) |
| `DJANGO_DEBUG` | `False` |
| `DATABASE_URL` | from Neon |
| `CLOUDINARY_URL` | from Cloudinary |
| `CORS_ALLOWED_ORIGINS` | fill in at step 5 (your Vercel address) |
| `CSRF_TRUSTED_ORIGINS` | fill in at step 5 (same value) |
| `NUM_PROXIES` | `0` for now (step 6) |
| `HEALTH_SHOW_NETWORK_INFO` | `True` for now (step 6) |

   `DJANGO_ALLOWED_HOSTS` is not needed: Render's own address is added automatically.
4. Create the service. The first build takes several minutes. When it is live, open
   `https://YOUR-SERVICE.onrender.com/api/health/`. You should see `{"status": "ok", ... "postgis": "3.x ..."}`.
   (The first visit after a quiet period is slow: that is the cold start.)
5. Write down the service address.

## 4. Vercel: the website
1. In your repository open `frontend/vercel.json` and replace `REPLACE-WITH-YOUR-RENDER-SERVICE.onrender.com` with your
   Render host name (no `https://`). Commit and push.
2. Vercel > Add New > Project > import the repository.
   - Root directory: `frontend`
   - Framework preset: Vite (detected). Build command `npm run build`, output directory `dist`.
3. Optional environment variables (build time): `VITE_TILE_URL`, `VITE_TILE_ATTRIBUTION` (see `frontend/.env.example`).
   Skip them for the first deploy: the map uses OpenStreetMap's public server, which is fine for a demo.
4. Deploy. Note your address, for example `https://civiceye.vercel.app`.

## 5. Connect them
1. In Render set `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to your Vercel address, with `https://` and no
   trailing slash, e.g. `https://civiceye.vercel.app`. Save (Render redeploys).
2. Open `https://YOUR-SITE.vercel.app/api/health/` (the Vercel address, not Render's). You should see the same
   health answer: this proves the forwarding works, including the trailing slash.
   - If you get Vercel's own 404 page: `vercel.json` was not committed or the root directory is wrong.
   - If the address changes to one without the final `/` and fails: tell me, there is a fix.

## 6. Find the right `NUM_PROXIES`
The rate limiter must see each visitor's real address. Between the internet and Django there are proxies (Vercel,
Render). Each adds an address to the `X-Forwarded-For` header, and the real visitor is a fixed number of places from the END.
1. With `HEALTH_SHOW_NETWORK_INFO=True`, open `https://YOUR-SITE.vercel.app/api/health/`.
2. Read `x_forwarded_for`, for example `"203.0.113.7, 76.76.21.9"`. Find **your own public address** (search "what is
   my IP") in that list.
3. Count from the right: the last entry is 1, the one before is 2, and so on. The position of YOUR address is
   `NUM_PROXIES`. In the example above, that is 2.
4. Set `NUM_PROXIES` to that number in Render. After the redeploy, `client_ip` on the health page must show your own address.
5. Ask a friend on another network to open the same page: they must see THEIR address (it must differ from yours).
6. Remove `HEALTH_SHOW_NETWORK_INFO` (or set it to `False`).

If you leave `NUM_PROXIES=0`, every visitor looks like the proxy and everybody shares one login limit of 10 per minute.

## 7. Create the first admin
Render's free plan has no shell, so run this on your laptop against the Neon database. The password is typed only in
your terminal; do not save the connection string in any file.

PowerShell, in `C:\dev\civic-eye`:
```
$env:NEON_URL = "paste the DATABASE_URL here"
docker compose run --rm -e DATABASE_URL=$env:NEON_URL backend python manage.py createsuperuser
Remove-Item Env:NEON_URL
```
Use your real email (it is the login) and a strong password. Then log in on the website. The account has the admin
role; you can promote others on the Admin page.

## 8. Smoke test (about 10 minutes)
- Register a new account on the live site, log in, refresh the page (you stay logged in).
- Report a problem with 2 photos. The photos load from an address starting `https://res.cloudinary.com/`.
- Open the map: the pin appears; "near me" works (browsers allow location only on https, which you now have).
- Remove one photo: it disappears from the page and from the Cloudinary media library.
- As admin: move the report Pending > Under review with a note; log in as a second account and see the note.
- Open the Django admin at `https://YOUR-SERVICE.onrender.com/admin/`: it has its styles.
- Wait 20 minutes, reload: the first request is slow (cold start), then normal.

## Updating later
Push to GitHub. Vercel and Render redeploy on their own. The database tables are updated when the backend starts.

## Rolling back
Render: Events/Deploys > pick an earlier deploy > Rollback. Vercel: Deployments > an earlier one > Promote to
production. Database changes made by a migration are NOT undone by a rollback: for a risky migration, test it on a
Neon branch first.

## If a secret leaks
Rotate it at the provider (new database password in Neon, new API secret in Cloudinary, new `DJANGO_SECRET_KEY` in
Render; a new secret key logs everybody out, which is fine), update Render, and redeploy. If it was committed to git,
rotating is mandatory: deleting the commit later does not help.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| Render build fails at `pip install` | A typo in `requirements.txt`; read the build log. |
| Service starts, then crashes with "Missing required environment variable" | A variable from step 3 is missing. |
| `/api/health/` shows `DisallowedHost` | Open it through the address Render gave; for a custom domain add `DJANGO_ALLOWED_HOSTS`. |
| Login works but you are logged out on refresh | The cookie is not reaching the backend: check that you use the Vercel address and that `vercel.json` has the correct Render host. |
| "CSRF verification failed" | `CSRF_TRUSTED_ORIGINS` does not exactly equal the Vercel address (scheme included, no trailing slash). |
| Photo upload fails with 500 | `CLOUDINARY_URL` missing or wrong; check Render logs. |
| Photos show but a deleted photo stays in Cloudinary | Look at the Render logs around the delete for a Cloudinary error. |
| Everything is slow for a minute | Render cold start (free plan). |
| 429 "Too many requests" for everybody | `NUM_PROXIES` is wrong (step 6). |

## What is not covered yet
Custom domain, email sending (password reset), error monitoring, a shared store for rate-limit counters, and a
stricter Content-Security-Policy are in the hardening step.
