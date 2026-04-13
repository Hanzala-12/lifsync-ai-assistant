# LifeSync AI Assistant

LifeSync is a full-stack personal operations platform that turns raw inbox and document noise into structured actions, reminders, and financial/household tracking insights.

This repository is designed as a portfolio-grade project that demonstrates product thinking, backend architecture, frontend UX delivery, scheduler automation, and production-oriented development practices.

## Product Highlights

- Secure JWT auth with protected UI routes.
- Multi-source ingestion: file upload, Gmail, Outlook, and WhatsApp exports.
- AI-assisted extraction of actionable items from unstructured text.
- Unified dashboard for urgency, overdue work, and module-level summaries.
- Demo mode, in-app notifications, and streaming progress feedback for AI workflows.
- Utility Bill Tracker with provider support, due-date intelligence, and scheduled checks.
- Fuel Log module with vehicle management, spend trends, anomaly detection, and efficiency insights.
- Medication Tracker with refill lifecycle management, due/overdue status, and automated reminder dispatch.
- Scheduled background jobs for reminders, utility checks, medication reminders, grocery sync, and monthly reporting.

## April 2026 Release Update

### AI extraction reliability and safety

- Strict extraction output schemas and validation-first parsing pipeline.
- Repair-loop handling for malformed AI output (no silent drops on parse failures).
- AI response audit trail (`ai_response_log`) with retention cleanup job.
- Grounding verification for extracted fields against source text.
- Confidence and source-text tracking on extracted items.
- Long-document token budgeting, chunking, and deduped merge handling.
- OCR quality scoring (`high`/`medium`/`low`) with quality metadata persisted on documents.

### Workflow and product UX upgrades

- Demo mode with seed/clear endpoints and empty-state dashboard call-to-action.
- Streaming extraction progress (SSE): Upload -> OCR -> Classify -> AI Analysis -> Review.
- Bulk review actions for extracted items (confirm, reject, due-date update).
- Soft delete and restore support across documents/items/utility accounts.
- Offline banner and stale-data indicators across module pages.
- Enhanced utility, fuel, and medication workflows with Pakistani date/currency formatting.
- In-app notifications center with unread tracking and mark-read/mark-all endpoints.

### Billing/task completion loop

- Utility bill mark-paid endpoint and UI flow with outstanding-count updates.
- Extracted item mark-done endpoint and optimistic UI completion handling.
- Utility and task completion data persisted with timestamps for reporting and reminders.

### Infrastructure and operations

- Rate limiting on sensitive AI/upload endpoints.
- Retry/backoff wrapper for AI provider calls.
- CORS restricted by configured frontend origin.
- Structured logging with request/user correlation and Sentry integration.
- Readiness/liveness endpoints and compose healthcheck coverage.
- APScheduler SQLAlchemy job store and recurring operational jobs.

### CI and engineering quality

- CI pipeline expanded with lint/type/test/audit gates.
- Pre-commit hooks for static quality and secret hygiene.
- Database schema upgrades expanded via Alembic revisions for v4 features.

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
- `/upload`
- `/utility`
- `/fuel`
- `/medications`
- `/groceries`
- `/documents`
- `/items`
- `/mail`
- `/replies`
- `/search`
- `/settings`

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

Install backend developer tooling first if you want to run the full backend checks locally:

```bash
cd backend
pip install -r requirements-dev.txt
```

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
