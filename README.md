# LifeSync AI Assistant

LifeSync is a full-stack personal operations platform that turns raw inbox and document noise into structured actions, reminders, and financial/household tracking insights.

This repository is designed as a portfolio-grade project that demonstrates product thinking, backend architecture, frontend UX delivery, scheduler automation, and production-oriented development practices.

## Product Highlights

- Secure JWT auth with protected UI routes.
- Multi-source ingestion: file upload, Gmail, Outlook, and WhatsApp exports.
- AI-assisted extraction of actionable items from unstructured text.
- Unified dashboard for urgency, overdue work, and module-level summaries.
- Utility Bill Tracker with provider support, due-date intelligence, and scheduled checks.
- Fuel Log module with vehicle management, spend trends, anomaly detection, and efficiency insights.
- Medication Tracker with refill lifecycle management, due/overdue status, and automated reminder dispatch.
- Scheduled background jobs for reminders, utility checks, medication reminders, grocery sync, and monthly reporting.

## What Was Recently Implemented

### Fuel Log Module

- Backend data model for vehicles and fuel logs.
- Full API surface for vehicle CRUD, fuel logging, monthly spend charting, and efficiency trend analytics.
- Monthly anomaly detection in spend patterns.
- Frontend route and page at `/fuel` with:
	- summary cards,
	- anomaly banner,
	- vehicle-aware charts,
	- fuel log history,
	- add-vehicle and add-log flows.

### Medication Tracker Module

- Backend data model for medications and refill logs.
- API endpoints for medication CRUD, refill history, due list, summary, and chart data.
- Refill status computation (`ok`, `due_soon`, `overdue`) with refill buffer logic.
- Daily scheduler job for refill reminders with idempotency guard (`reminder_sent`).
- Frontend route and page at `/medications` with:
	- medication list and status badges,
	- refill logging workflow,
	- fill history drawer,
	- monthly spend chart,
	- due/overdue indicators.

### Dashboard Integration

- Extended summary payload to include:
	- `fuel`: monthly spend + anomaly flag/message,
	- `medications`: active count, due count, overdue count, monthly spend.
- Added dashboard cards linking directly to Fuel and Medication workflows.

## Technology Stack

### Backend

- FastAPI
- SQLAlchemy (async)
- PostgreSQL
- Alembic
- APScheduler + SQLAlchemyJobStore
- OCR and parsing utilities (PyMuPDF, pytesseract)

### Frontend

- React + Vite + TypeScript
- Tailwind CSS
- React Router
- Recharts
- Custom data hooks and typed API client layer

## Repository Layout

- `backend/` API routes, models, services, scheduler logic, and migrations.
- `frontend/` React application, routes, components, hooks, and API clients.
- `docs/` operational and setup playbooks.
- `scripts/compose-up.ps1` safe project-scoped Docker up + cleanup workflow.
- `docker-compose.yml` local orchestration for backend, frontend, and PostgreSQL.

## Quick Start

### Docker (recommended)

```bash
docker compose up -d --build
```

Or run the project-safe cleanup + startup script:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compose-up.ps1 -Detach
```

Default local endpoints:

- Frontend: http://localhost:5173
- Backend: http://localhost:8000
- API docs: http://localhost:8000/docs
- PostgreSQL: localhost:5432

### Manual setup (Windows)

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

Optional frontend environment:

```env
VITE_API_URL=http://localhost:8000
```

## Key Frontend Routes

- `/dashboard`
- `/utility`
- `/fuel`
- `/medications`
- `/groceries`
- `/documents`
- `/items`
- `/search`

## Configuration

Set backend values in `backend/.env`.

Core app variables:

- `DATABASE_URL`
- `SECRET_KEY`
- `ALGORITHM`
- `ACCESS_TOKEN_EXPIRE_MINUTES`
- `FRONTEND_URL`

OAuth and integrations:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_REDIRECT_URI`

Push notifications:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_CLAIMS_EMAIL`

AI provider options:

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `GEMINI_API_KEY`

Scheduler and operations:

- `UTILITY_SCRAPER_MODE` (`live` or `mock`)
- `UTILITY_REQUEST_TIMEOUT`
- `UTILITY_DAILY_CHECK_HOUR`
- `SENTRY_DSN` (optional)
- `METRICS_ENABLED`
- `METRICS_BEARER_TOKEN` (optional)
- `ADMIN_EMAIL` (required for `/api/ops/job-health`)

## Quality Gates

Backend:

```bash
cd backend
python -m ruff check app tests
python -m mypy --config-file mypy.ini
python -m pytest -q
```

Frontend:

```bash
cd frontend
npx tsc --noEmit
npx vite build
```

## Operational Endpoints

- `GET /health` service liveness.
- `GET /ready` readiness + database check.
- `GET /metrics` Prometheus metrics (optional bearer auth).
- `GET /api/ops/job-health` scheduler run summary (admin protected).

## Engineering Notes

- API modules follow a consistent router/service/schema pattern for maintainability.
- New features are integrated into existing dashboard payloads to avoid endpoint sprawl.
- Scheduler jobs record execution outcomes for observability and operational troubleshooting.
- Docker workflow includes project-scoped cleanup to avoid accidental cross-project pruning.

## Documentation

- Gmail setup and operational playbook: [docs/GMAIL_SETUP_PLAYBOOK.md](docs/GMAIL_SETUP_PLAYBOOK.md)
- Contribution guide: [CONTRIBUTING.md](CONTRIBUTING.md)

## License

This project is licensed under MIT. See [LICENSE](LICENSE).
