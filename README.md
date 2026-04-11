# LifeSync

LifeSync is an AI-powered life admin assistant that scans emails and uploaded documents, extracts actionable tasks, and tracks reminders in a unified dashboard.

## Core Capabilities

1. JWT-based authentication and protected routes.
2. Document upload and OCR extraction pipeline.
3. AI-powered item extraction (Gemini or OpenRouter).
4. Gmail OAuth connection and inbox sync.
5. Dashboard analytics for unresolved and urgent items.
6. Reminder scheduling and notification workflows.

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
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Frontend:

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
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
8. `FRONTEND_URL`

AI provider (use one or both):

1. `OPENROUTER_API_KEY`
2. `OPENROUTER_MODEL`
3. `GEMINI_API_KEY`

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
