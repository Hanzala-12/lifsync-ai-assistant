# LifeSync

LifeSync is a full-stack personal operations platform that converts unstructured personal admin data into structured, actionable workflows. It combines document ingestion, email integration, extraction pipelines, reminders, and domain-specific tracking modules in a single application.

The project is built to demonstrate end-to-end product engineering: backend API design, asynchronous processing, AI-assisted extraction, relational data modeling, scheduler-based automation, and a typed frontend for operational workflows.

## What The Application Does

- Ingests information from uploaded documents, Gmail, Outlook, and WhatsApp exports.
- Extracts structured tasks, billing data, and medication information from unstructured text.
- Tracks utility accounts and bills, fuel usage, medication refills, reminders, and follow-up tasks.
- Surfaces upcoming work, overdue items, and module summaries through a unified dashboard.
- Supports review workflows for extracted data before it becomes part of the user's tracked records.

## Core Capabilities

- Authentication and protected application routes using JWT-based auth.
- AI-assisted extraction with schema validation, repair handling, audit logging, and grounding checks.
- OCR quality scoring, long-document chunking, and extraction status tracking.
- Utility billing workflows with due-date management, mark-paid actions, and reminder support.
- Fuel and medication modules with summary views, history, trends, and operational alerts.
- In-app notifications, demo mode, streaming progress feedback, and offline/stale-data indicators.
- Scheduled background jobs for reminders, bill checks, medication prompts, grocery sync, and reporting.

## Engineering Focus

- FastAPI service layer organized around routers, schemas, models, and domain services.
- Async SQLAlchemy with PostgreSQL and Alembic-managed schema evolution.
- Operational safeguards including rate limiting, CORS restrictions, health checks, and structured logging.
- Observability support through metrics, request correlation, scheduler health reporting, and Sentry integration.
- Frontend built with React, TypeScript, and a typed API layer for predictable data flows.
- CI-oriented quality gates with linting, type checks, tests, and dependency audit coverage.

## Tech Stack

### Backend

- FastAPI
- SQLAlchemy (async)
- PostgreSQL
- Alembic
- APScheduler with SQLAlchemy job store
- PyMuPDF and pytesseract for OCR and parsing

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Recharts

## Repository Structure

- `backend/` API routes, models, services, migrations, scheduler logic, and tests
- `frontend/` application pages, shared components, typed API utilities, and client-side workflows
- `docs/` setup notes and operational playbooks
- `scripts/compose-up.ps1` project-scoped Docker startup helper
- `docker-compose.yml` local orchestration for backend, frontend, and PostgreSQL

## Running Locally

### Docker

```bash
docker compose up -d --build
```

Or use the project helper script:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compose-up.ps1 -Detach
```

Default local endpoints:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- OpenAPI docs: `http://localhost:8000/docs`
- PostgreSQL: `localhost:5432`

### Manual Setup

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

## Configuration

Backend configuration lives in `backend/.env`.

Important variables:

- `DATABASE_URL`
- `SECRET_KEY`
- `FRONTEND_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `GEMINI_API_KEY`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `TIMEZONE`
- `SENTRY_DSN`

Reference values and optional settings are documented in [`backend/.env.example`](backend/.env.example).

## Quality Checks

Install backend development tooling if you want to run the full local checks:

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

- `GET /health` for service liveness
- `GET /ready` for readiness and database connectivity
- `GET /metrics` for Prometheus metrics
- `GET /api/ops/job-health` for scheduler health reporting

## Documentation

- [Gmail setup playbook](docs/GMAIL_SETUP_PLAYBOOK.md)
- [Contribution guide](CONTRIBUTING.md)

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
