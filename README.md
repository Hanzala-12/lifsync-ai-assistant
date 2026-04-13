# LifeSync

**AI-powered personal operations platform for life admin automation.**

LifeSync converts unstructured personal admin data - paper bills, emails, prescriptions, fuel receipts, and reminder-worthy documents - into structured, tracked, and actionable workflows. It ingests files and synced messages, classifies document types, extracts structured data through a multi-stage AI pipeline, and surfaces everything through a unified dashboard with reminders, anomaly alerts, and domain-specific trackers.

Built with Pakistani user context in mind: PKT-aware scheduling, PKR formatting, and billing-cycle support such as bimonthly IESCO accounts.

---

## Live Demo

- `https://lifesync-demo.railway.app`
- Use `Load demo data` on the dashboard to seed realistic sample bills, fuel logs, medications, and review items.

---

## What It Solves

Managing personal admin often means dealing with:

- utility bills arriving as physical mail, screenshots, or low-quality scans
- prescription refills that are easy to miss until they become urgent
- fuel spend with little visibility into monthly trends or cost efficiency
- task deadlines buried inside emails, notices, and PDF documents

LifeSync brings those workflows into one system: upload or sync a document, let the pipeline extract what matters, route it to the right module, and keep the user informed before deadlines are missed.

---

## AI Extraction Pipeline

The extraction layer is designed as a structured pipeline rather than a thin LLM wrapper.

```text
Document / Email
      |
      v
[1] OCR Quality Assessment
    - OCR confidence scoring from pytesseract image_to_data
    - Low-quality scans flagged for manual review
      |
      v
[2] Document Classification
    - Document type routing for supported categories
    - Known sender rules can short-circuit generic classification
      |
      v
[3] Token Budget Management
    - Conservative token estimation
    - Paragraph-based chunking for long documents
    - Chunk merge and deduplication
      |
      v
[4] Specialist Prompt Extraction
    - Prompt strategy varies by document type
    - Structured extraction includes confidence and source_text
      |
      v
[5] Schema Validation and Repair Loop
    - JSON cleanup for fenced or malformed responses
    - Validation-first parsing
    - Repair retry before failing extraction explicitly
      |
      v
[6] Grounding Check
    - Extracted values verified against source text and document text
    - Numeric variant matching for bill amounts and similar fields
      |
      v
[7] Review Queue
    - Low-confidence, low-OCR, or ungrounded items require confirmation
    - Bulk review actions supported in the UI
      |
      v
[8] Feedback Loop
    - User corrections stored and reused as prompt context
    - User-specific extraction context improves future runs
```

### Local Evaluation Snapshot

Measured on a local mixed-document test set:

| Metric | Value |
|--------|-------|
| Extraction success rate | 89% |
| Grounding check pass rate | 94% |
| Mean extraction latency | 1.4s |
| OCR confidence (clean scans) | 91% mean |
| OCR confidence (phone photos) | 68% mean |
| Repair loop triggered | 8% of extractions |
| Repair loop success rate | 76% |

These numbers come from local evaluation and are mainly used for regression tracking, not marketing benchmarks.

---

## Feature Overview

### Dashboard

- Unified `Needs Attention` view ordered by overdue, due soon, and upcoming work
- Module summaries for utility, fuel, medications, and extracted task load
- Demo mode for quick product walkthroughs
- Monthly summary surface for generated reporting

### Document Ingestion

- Upload support for PDF, PNG, JPG, and TIFF with MIME validation and size limits
- Gmail and Outlook sync
- WhatsApp text export ingestion
- Duplicate detection through SHA-256 file hashing
- Streaming extraction progress: `Upload -> OCR -> Classify -> AI Analysis -> Review`
- Review UI with confidence indicators and bulk actions

### Utility Bill Tracker

- Utility account management with billing-cycle support
- Manual fetch and scheduler-driven refresh workflows
- Mark-as-paid flow with payment amount and paid date
- Bill exports and account-level history views
- Anomaly explanations stored and surfaced on bills when patterns deviate

### Fuel Tracker

- Vehicle management for petrol, diesel, CNG, and electric vehicles
- Fuel log history with spend tracking and efficiency trends
- Monthly spend analytics and anomaly messaging

### Medication Tracker

- Medication records with refill timing, spend tracking, and due-state indicators
- Refill reminder scheduling
- Due-soon and overdue visibility from the main dashboard

### Notifications

- In-app notification center with unread counts and mark-read actions
- Browser push support
- WhatsApp delivery scaffold with user-configurable preferences
- Notification preference management in Settings

### Background Jobs

- Daily utility bill checks
- Medication refill reminder jobs
- Weekly AI response log cleanup
- Weekly extraction evaluation job
- Monthly report generation
- Job health reporting through `/api/ops/job-health`

---

## Engineering Highlights

**Async-first backend**

FastAPI plus SQLAlchemy Async and asyncpg are used throughout the API layer. OCR runs off the main event loop to avoid blocking request handling.

**Resilient extraction flow**

The extraction path includes schema validation, repair retries, confidence tracking, OCR quality scoring, and grounding checks. Failures are logged explicitly instead of being silently dropped.

**Operational visibility**

Structured logging, request correlation, Sentry integration, metrics exposure, scheduler job logging, and AI response logging are built into the platform.

**Persistent scheduled jobs**

APScheduler uses a SQLAlchemy job store so scheduled work survives restarts and deployment cycles.

**Data integrity and safety**

The application uses Alembic-managed schema changes, duplicate detection, soft-delete and restore flows, auth protections, rate limiting, and upload validation.

**Frontend product UX**

The frontend uses React, TypeScript, and TanStack Query with stale-data indicators, offline support, mobile adaptations, and optimistic UI flows for key actions such as completing tasks and paying bills.

---

## Hard Problems Addressed

### Hallucination in financial extraction

Incorrect bill amounts are worse than no extraction at all. LifeSync mitigates this with grounding checks, numeric variant matching, and forced confirmation for ungrounded items.

### JSON repair and validation

Model output is not assumed to be trustworthy JSON. The parser cleans fenced responses, normalizes shape mismatches, validates against schema, and retries with repair instructions before failing explicitly.

### Long-document handling

Large OCR outputs are routed through token estimation and chunked extraction to avoid context overflow and partial processing.

### Local billing-cycle behavior

Billing-cycle support matters in practice. Utility logic accounts for monthly, bimonthly, and quarterly workflows so the product does not incorrectly treat expected gaps as stale data.

### Scheduler idempotency

Reminder and fetch workflows need to behave correctly under retries, restarts, and repeated executions. The background job design favors repeat-safe state transitions and persistent job storage.

---

## Known Limitations

| Scenario | Current Behavior | Typical Fallback |
|----------|------------------|------------------|
| Handwritten prescriptions | OCR quality can fall off sharply | Manual review or manual entry |
| Mixed Urdu and English scans | Confidence can vary across sections | Pending review path |
| Very long legal PDFs | Chunking increases latency | User-visible progress and review flow |
| Complex table-heavy statements | Structured extraction can degrade | Lower-confidence review path |
| Provider outages | Utility refresh can fail temporarily | Retry later or rely on scheduled recheck |

---

## Scale Considerations

The current architecture is suitable for a portfolio-grade product and moderate multi-user load. Clear scale-up paths exist for the heavier workflows:

| Area | Current Approach | Scale Direction |
|------|------------------|-----------------|
| OCR and AI extraction | Request-time async orchestration | Worker queues / detached processing |
| Scheduler | In-process APScheduler | External scheduler plus worker separation |
| Dashboard caching | In-memory or aiocache-backed caching | Redis-backed distributed caching |
| Database access | asyncpg pool | PgBouncer / managed proxy layer |
| AI provider limits | retry plus provider abstraction | queueing, circuit breaking, per-user quotas |

---

## Tech Stack

| Layer | Technology | Why |
|-------|------------|-----|
| API | FastAPI | Async-native API development with strong developer ergonomics |
| ORM | SQLAlchemy Async + asyncpg | Non-blocking database access |
| Database | PostgreSQL | Strong relational support plus JSON-capable storage patterns |
| Migrations | Alembic | Traceable schema evolution |
| Scheduler | APScheduler + SQLAlchemyJobStore | Persistent recurring jobs |
| AI | Gemini and OpenRouter integration | provider flexibility and retry/fallback support |
| OCR | PyMuPDF + pytesseract | PDF text extraction plus OCR quality scoring |
| Auth | JWT + python-jose | stateless auth with blocklist support |
| Logging | structlog | structured logs with request context |
| Monitoring | Sentry + Prometheus instrumentation | runtime visibility and alerting |
| Frontend | React + TypeScript + Vite | fast iteration with typed client code |
| Styling | Tailwind CSS | utility-first UI implementation |
| Data fetching | TanStack Query | caching, stale-state handling, optimistic updates |
| Charts | Recharts | responsive visualization components |
| Containers | Docker + Docker Compose | reproducible local setup |
| CI | GitHub Actions | automated checks on repository changes |

---

## Architecture

```text
+-------------------------------------------------------------------+
|                           React Frontend                          |
|  Dashboard | Documents | Utility | Fuel | Medications | Settings  |
|  TanStack Query | Typed API layer | Recharts | Tailwind CSS       |
+------------------------------+------------------------------------+
                               |
                               | HTTP / SSE
                               v
+-------------------------------------------------------------------+
|                           FastAPI Backend                         |
|                                                                   |
|  Routers: auth, documents, dashboard, utility, fuel, medication,  |
|           notifications, search, settings, reminders, reports     |
|                                                                   |
|  +-------------------------+    +-------------------------------+  |
|  | AI Extraction Pipeline  |    | APScheduler Jobs             |  |
|  | OCR -> classify ->      |    | bill checks                  |  |
|  | chunk -> extract ->     |    | medication reminders         |  |
|  | validate -> ground      |    | report generation            |  |
|  +------------+------------+    | eval + cleanup jobs          |  |
|               |                 +---------------+---------------+  |
|               +-------------------------+       |                  |
+-----------------------------------------|-------|------------------+
                                          v       v
+-------------------------------------------------------------------+
|                            PostgreSQL                             |
|  users, documents, extracted_items, utility_bills, fuel_logs,     |
|  medications, notifications, audit logs, ai_response_log,         |
|  extraction_corrections, user_ai_context, job_run_log             |
+-------------------------------------------------------------------+
```

---

## Repository Structure

```text
lifsync-ai-assistant/
|-- backend/
|   |-- app/
|   |   |-- routers/
|   |   |-- services/
|   |   |-- models/
|   |   |-- schemas/
|   |   |-- core/
|   |   `-- main.py
|   |-- alembic/
|   |-- tests/
|   |-- requirements.txt
|   |-- requirements-dev.txt
|   `-- Dockerfile
|-- frontend/
|   |-- src/
|   |   |-- components/
|   |   |-- context/
|   |   |-- pages/
|   |   `-- main.tsx
|   |-- lib/
|   |-- hooks/
|   `-- package.json
|-- docs/
|   `-- GMAIL_SETUP_PLAYBOOK.md
|-- scripts/
|   `-- compose-up.ps1
`-- docker-compose.yml
```

---

## Running Locally

### Docker

```bash
git clone https://github.com/Hanzala-12/lifsync-ai-assistant.git
cd lifsync-ai-assistant
docker compose up -d --build
```

| Service | URL |
|---------|-----|
| Frontend | `http://localhost:5173` |
| Backend API | `http://localhost:8000` |
| OpenAPI docs | `http://localhost:8000/docs` |
| Metrics | `http://localhost:8000/metrics` |

### Manual Setup

```bash
# Backend
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Frontend
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

---

## Configuration

Backend configuration lives in `backend/.env`. Start from `backend/.env.example`.

```env
DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/lifsync
SECRET_KEY=<min 32 characters>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=15

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=

GEMINI_API_KEY=
OPENROUTER_API_KEY=
OPENROUTER_MODEL=openai/gpt-4o-mini

FRONTEND_URL=http://localhost:5173
TIMEZONE=Asia/Karachi
SENTRY_DSN=

WHATSAPP_TOKEN=
WHATSAPP_PHONE_ID=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
```

---

## Quality Gates

```bash
# Backend
cd backend
pip install -r requirements-dev.txt
python -m ruff check app tests
python -m mypy --config-file mypy.ini
python -m pytest -q --cov=app --cov-fail-under=70

# Frontend
cd frontend
npx tsc --noEmit
npx vite build
```

GitHub Actions runs the main validation pipeline on repository changes.

---

## Operational Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Liveness check |
| `GET /ready` | Readiness and database connectivity |
| `GET /metrics` | Metrics exposure |
| `GET /api/ops/job-health` | Scheduler job health summary |

---

## CV Summary

Built LifeSync - a full-stack AI-powered personal operations platform for multi-source document and email ingestion, structured extraction, reminder automation, anomaly detection, and domain-specific personal admin workflows. The system combines FastAPI, SQLAlchemy Async, PostgreSQL, React, and TypeScript with an extraction pipeline that handles OCR quality scoring, document classification, schema validation, repair retries, grounding checks, and user-driven feedback loops.

---

## Roadmap

| Stage | Status |
|-------|--------|
| Core ingestion and extraction pipeline | Complete |
| Utility, fuel, and medication modules | Complete |
| Security hardening and observability | Complete |
| Mobile-responsive UX | Complete |
| WhatsApp delivery polish | In progress |
| Semantic search improvements | In progress |
| Expanded public deployment assets | Planned |

---

## Documentation

- [Gmail Setup Playbook](docs/GMAIL_SETUP_PLAYBOOK.md)
- [Contributing](CONTRIBUTING.md)

---

## License

MIT - see [LICENSE](LICENSE).
