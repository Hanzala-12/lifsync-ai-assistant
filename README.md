# LifeSync

LifeSync is an AI-powered life admin assistant that scans emails and uploaded documents, extracts actionable tasks, and tracks reminders in a unified dashboard.

## Core Capabilities

1. JWT-based authentication and protected routes.
2. Document upload and OCR extraction pipeline.
3. AI-powered item extraction (Gemini or OpenRouter).
4. Gmail OAuth connection and inbox sync.
5. Dashboard analytics for unresolved and urgent items.
6. Reminder scheduling and notification workflows.
7. Utility Bill Tracker for electricity, gas, internet, and water providers.
8. Manual and scheduled bill fetch workflows with budget alerts and split-share calculations.
9. Utility analytics, 6-month comparison charts, and CSV/PDF export.

## Tech Stack

### Backend

1. FastAPI
2. SQLAlchemy Async + asyncpg
3. PostgreSQL + Alembic
4. APScheduler
5. PyMuPDF / pytesseract

### Frontend

1. React + Vite
2. Tailwind CSS
3. React Router
4. TanStack Query
5. Recharts

## Repository Structure

1. `backend/` - API, models, services, migrations.
2. `frontend/` - UI application.
3. `docs/` - setup and operational playbooks.
4. `docker-compose.yml` - local multi-service orchestration.

## Quick Start

### Option 1: Docker

```bash
docker compose up --build
```

Recommended for day-to-day use in VS Code (automatic cleanup included):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compose-up.ps1 -Detach
```

This script performs project-scoped cleanup before and after compose up.
It only prunes resources labeled for this LifeSync stack, and only when they are unused.

VS Code task:

1. Open Command Palette.
2. Run Tasks: Run Task.
3. Choose LifeSync: Docker Up (Auto Cleanup).

Default endpoints:

1. Frontend: http://localhost:5173
2. Backend: http://localhost:8000
3. PostgreSQL: localhost:5432

### Option 2: Manual (Windows)

Backend:

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Set frontend API target in `frontend/.env`:

```env
VITE_API_URL=http://localhost:8000
```

## Environment Variables

Configure these in `backend/.env`:

1. `DATABASE_URL`
2. `SECRET_KEY`
3. `ALGORITHM`
4. `ACCESS_TOKEN_EXPIRE_MINUTES`
5. `GOOGLE_CLIENT_ID`
6. `GOOGLE_CLIENT_SECRET`
7. `GOOGLE_REDIRECT_URI`
8. `MICROSOFT_CLIENT_ID`
9. `MICROSOFT_CLIENT_SECRET`
10. `MICROSOFT_REDIRECT_URI`
11. `VAPID_PUBLIC_KEY`
12. `VAPID_PRIVATE_KEY`
13. `VAPID_CLAIMS_EMAIL`
14. `FRONTEND_URL`
15. `UTILITY_SCRAPER_MODE` (`live` or `mock`)
16. `UTILITY_REQUEST_TIMEOUT` (seconds)
17. `UTILITY_DAILY_CHECK_HOUR` (0-23)
18. `SENTRY_DSN` (optional)
19. `METRICS_ENABLED` (`true` or `false`)
20. `METRICS_BEARER_TOKEN` (optional bearer token for `/metrics`)
21. `ADMIN_EMAIL` (required for `/api/ops/job-health` access)

AI provider (use one or both):

1. `OPENROUTER_API_KEY`
2. `OPENROUTER_MODEL`
3. `GEMINI_API_KEY`

## Quality Gates

Backend checks:

```bash
cd backend
python -m ruff check app tests
python -m mypy --config-file mypy.ini
python -m pytest -q
```

Frontend checks:

```bash
cd frontend
npx tsc --noEmit
npx vite build
```

Full stack smoke check:

```bash
docker compose up -d --build postgres backend frontend
docker compose ps
```

## Operational Endpoints

1. `GET /health` returns service liveness.
2. `GET /ready` verifies API readiness and DB connectivity.
3. `GET /metrics` exposes Prometheus metrics. If `METRICS_BEARER_TOKEN` is set, send `Authorization: Bearer <token>`.
4. `GET /api/ops/job-health` shows scheduler job outcomes for the last 7 days (admin-auth only).

## Automatic Docker Cleanup

The script [scripts/compose-up.ps1](scripts/compose-up.ps1) implements safe automatic cleanup.

What it does:

1. Uses a dedicated buildx builder per project name, so builder cache cleanup stays project-local.
2. Runs docker image prune for dangling project images only.
3. Runs docker container prune for stopped project containers only.
4. Runs docker volume prune for unused project volumes only.
5. Runs docker builder prune for the dedicated project builder only.

Safety guarantees:

1. Latest tagged images are kept because image prune targets only dangling images.
2. Running containers are kept because container prune removes only stopped containers.
3. Volumes used by running services are kept because volume prune removes only unused volumes.
4. Other projects are not touched because all prune commands are filtered by project labels or dedicated builder scope.

## Utility Bill Tracker

The Utility module provides complete bill lifecycle support:

1. Add and manage utility accounts from `/utility` in the frontend.
2. Fetch latest bills manually (`/api/utility/accounts/{id}/fetch`) or via daily scheduler.
3. Track due dates, overdue status, paid status, and budget threshold alerts.
4. Split bill amount across household/team members.
5. Compare monthly trends and export account history to CSV/PDF.

Supported categories include:

1. Electricity
2. Gas
3. Internet
4. Water

## Recent Reliability Improvements

1. OAuth callback state now preserves trusted frontend origin (localhost/127.0.0.1), reducing callback mismatch issues.
2. Frontend auth API fallback points to backend port `8000` for local consistency.
3. IESCO scraping endpoint updated to `https://bill.pitc.com.pk/iescobill`.
4. No-bill detection logic tightened to avoid false negatives from generic page text (for example, `invalid` tokens in markup).

## Gmail Setup Guide

For personal-use and production rollout instructions, see [docs/GMAIL_SETUP_PLAYBOOK.md](docs/GMAIL_SETUP_PLAYBOOK.md).

## Security Notes

1. Never commit `.env` files or API keys.
2. Rotate keys if they are exposed.
3. Keep OAuth clients separate for local and production environments.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
