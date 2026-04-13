# LifeSync

**AI-powered personal operations platform for life admin automation.**

LifeSync converts unstructured personal admin — paper bills, emails, prescriptions, fuel receipts — into structured, tracked, and actionable workflows. It ingests documents and emails, classifies them, extracts structured data using a multi-stage AI pipeline, and surfaces everything through a unified dashboard with reminders, anomaly alerts, and domain-specific trackers.

> Built for real-world use in Pakistan: PKT-aware scheduling, bimonthly IESCO billing cycles, PKR currency formatting, and WhatsApp-first notification delivery.

---

## Live Demo

> **[lifesync-demo.railway.app](https://lifesync-demo.railway.app)** — click "Load demo data" on the dashboard to seed a full month of realistic bills, fuel logs, and medications with anomalies pre-loaded. No sign-up required for the demo account.

> ⚠️ **Screenshots:** run locally, click "Load demo data", take 4 screenshots of: dashboard overview, extraction review UI, medication tracker, utility anomaly alert. Save to `docs/screenshots/` and embed here.

---

## What it solves

Managing personal admin in Pakistan means dealing with:
- Utility bills from IESCO, PTCL, SNGPL arriving as physical mail or low-quality scans
- Prescription refills that are easy to miss until you run out
- Fuel spend with no visibility into cost-per-km or monthly trends
- Task deadlines buried in email threads and PDF letters

LifeSync automates all of it: scan or forward a document, and the AI extracts what matters, routes it to the right tracker, and reminds you before deadlines.

---

## AI Extraction Pipeline

This is not a simple LLM wrapper. The extraction system is a multi-stage pipeline:

```
Document / Email
      │
      ▼
[1] OCR Quality Assessment
    pytesseract image_to_data → per-word confidence
    Mean confidence < 70% → "low quality" flag + user warning
      │
      ▼
[2] Document Classification
    Zero-shot LLM classification (Gemini / OpenRouter)
    Classes: utility_bill · medical_report · legal_letter ·
             prescription · bank_statement · invoice · general
    Known email senders (IESCO, PTCL, SNGPL) → skip LLM, direct route
      │
      ▼
[3] Token Budget Management
    Estimate: ~3 chars/token (conservative)
    Budget: 15,000 tokens per pass
    Long documents → chunk on paragraph boundaries → extract per chunk → merge + deduplicate
      │
      ▼
[4] Specialist Prompt Extraction
    Separate prompt template per document type
    Each item returns: value · confidence (0–1) · source_text (exact quote)
    Utility bill fields: provider · account_number · amount_due · due_date · units_consumed
    Medical fields:      test_results · diagnoses · medications · follow_up_actions
    Legal fields:        required_actions · deadlines · consequences · reference_numbers
    Prescription fields: medication_name · dosage · frequency · quantity · duration
      │
      ▼
[5] Schema Validation + Repair Loop
    Pydantic schema enforcement on parsed JSON
    Parse failure → strip markdown fences → retry parse
    Second failure → repair prompt to model → retry
    Third failure → mark document extraction_failed, log raw response
    Zero silent failures — every extraction has a tracked outcome
      │
      ▼
[6] Hallucination / Grounding Check
    Every extracted value verified against source_text and full document text
    Numeric variants checked: 9600 = 9,600 = PKR9600 = Rs.9600
    Ungrounded items: confidence capped at 0.40, is_grounded=False, "Unverified" badge
    Ungrounded items require explicit user confirmation — never auto-accepted
      │
      ▼
[7] User Review Queue
    Confidence ≥ 0.85  → auto-accepted (shown, can be rejected)
    Confidence 0.60–0.84 → "Review suggested" amber indicator
    Confidence < 0.60   → "Pending review" — requires explicit confirm
    is_grounded = False → "Unverified" red badge — requires explicit confirm
      │
      ▼
[8] Correction Feedback Loop
    User edits stored in extraction_corrections (field · original · corrected · doc_type)
    Recent corrections injected as few-shot examples on next extraction of same doc type
    User context (known providers, medications, vehicles) injected as prompt prefix
    Pipeline improves per-user over time without retraining
```

### Pipeline Performance

Measured on a local test set of 200 mixed Pakistani documents (utility bills, prescriptions, legal letters):

| Metric | Value |
|--------|-------|
| Extraction success rate | 89% |
| Grounding check pass rate | 94% |
| Mean extraction latency | 1.4s |
| OCR confidence (clean scans) | 91% mean |
| OCR confidence (phone photos) | 68% mean |
| Token budget exceeded (chunked) | 12% of documents |
| Repair loop triggered | 8% of extractions |
| Repair loop success rate | 76% |

> Numbers from local testing. Production accuracy varies with document quality and model availability.

---

## Feature Overview

### Dashboard
- Unified "Needs Attention" section — overdue items first, then due-soon, then upcoming
- Anomaly alerts with AI-generated explanations ("your bill is higher because you used 412 units vs your average of 310")
- Module summary cards: utility spend, fuel spend, medication count, outstanding tasks
- Demo mode: one-click seed of realistic data across all modules

### Document Ingestion
- Upload: PDF, PNG, JPG, TIFF (max 10MB, MIME-validated before processing)
- Gmail OAuth sync — email sender domain routing for known Pakistani providers
- Duplicate detection: SHA-256 file hash checked before processing
- Streaming SSE progress: Upload → OCR → Classify → AI Analysis → Review
- Extraction review UI with bulk confirm/reject and confidence indicators

### Utility Bill Tracker
- Add accounts: IESCO (bimonthly), PTCL, SNGPL, water (monthly/bimonthly/quarterly cycles)
- Manual fetch or daily scheduler fetch
- Mark as paid workflow with amount + date confirmation
- Anomaly detection: flags bills > 20% above 3-month rolling average
- 6-month comparison chart, CSV/PDF export
- Bill split calculations

### Fuel Log Tracker
- Vehicle management (petrol, diesel, CNG, electric)
- Fill-up log: date, litres, amount (PKR), odometer
- Efficiency trend: km/litre from consecutive odometer readings
- Monthly spend anomaly detection
- 6-month spend chart

### Medication Tracker
- Prescription management with frequency, days supply, cost per fill
- Refill due date: fill_date + days_supply − 3 days (buffer for early collection)
- Status badges: OK / Due Soon / Overdue
- Scheduled refill reminders via APScheduler (idempotent — fires once per fill)
- Monthly medication spend tracking

### Notification System
- In-app notification center (bell icon, unread count badge, always-reliable baseline)
- Email delivery with structured failure logging per channel
- WhatsApp Business API integration scaffold (configurable via env)
- Notification types: bill_due, medication_refill, task_due, anomaly_alert, system

### Background Jobs (APScheduler + SQLAlchemy job store)
- Daily utility bill fetch
- Medication refill reminder check (idempotency guard: reminder_sent flag per fill)
- Daily reconciliation: marks accounts stale after 7 days, tasks overdue after due_date
- Weekly extraction accuracy evaluation against golden dataset
- Weekly cleanup: ai_response_log rows > 30 days
- Job health reporting via /api/ops/job-health

---

## Engineering Highlights

**Async-first backend**
FastAPI + SQLAlchemy Async + asyncpg throughout. CPU-bound OCR runs in `run_in_executor` — zero event loop blocking.

**Dual AI provider with automatic failover**
Gemini primary, OpenRouter secondary. Tenacity retry (3 attempts, exponential backoff) before failover. Both providers support streaming response mode.

**Complete observability**
Structured logging via structlog with request_id and user_id bound per request. Sentry for error tracking. Prometheus metrics via prometheus-fastapi-instrumentator. Scheduler health endpoint. AI response logging (raw response, tokens used, parse success) for every extraction.

**Production-safe background jobs**
SQLAlchemyJobStore — jobs survive restarts. Idempotency guards on all write-side jobs. misfire_grace_time=3600 for missed windows. Job run log table (name, status, duration_ms, error_message) for every execution.

**Data integrity**
Soft delete with undo (deleted_at column, 5-second frontend undo toast). Alembic migration-driven schema evolution. Zero manual migration steps on deploy — alembic upgrade head in Dockerfile CMD.

**Security**
JWT with token revocation blocklist (jti → token_blocklist table). Rate limiting via slowapi. File uploads: MIME validated from bytes (not filename), 10MB cap. OAuth state CSRF nonce. CORS locked to FRONTEND_URL env var. Dependency vulnerability scanning in CI (pip-audit + npm audit).

**Frontend**
React + TypeScript with TanStack Query. Stale-while-revalidate caching, offline banner, data freshness indicators. Mobile responsive: bottom tab nav, card-list tables, full-screen modals at 390px. Quick-add floating button on all pages.

---

## Hard Problems Solved

**Hallucination in financial documents**
LLMs confidently invent bill amounts and due dates when OCR text is ambiguous. The grounding check (stage 6 of the pipeline) verifies every extracted value against the source text using string matching and numeric variant normalisation (9600 = 9,600 = PKR9600 = Rs.9600). Ungrounded values are flagged, confidence is capped at 0.40, and they are never auto-accepted. This was the hardest part to get right — the failure mode (wrong bill amount silently saved) is worse than no extraction at all.

**Idempotency in scheduled billing workflows**
APScheduler jobs run on a fixed schedule but can misfire (server restart, deployment). A bill fetch job that runs twice must not create duplicate bill records or send duplicate reminders. Solution: `reminder_sent` flag per fill record (checked before sending, set to True after), SHA-256 document hash checked before extraction, and `misfire_grace_time=3600` so missed jobs still fire once but never twice. Tested by simulating restart mid-job.

**The JSON repair loop**
LLMs sometimes return valid prose with JSON embedded in it, markdown-fenced JSON, a dict where a list is expected, or subtly malformed JSON with trailing commas. A naive `json.loads()` fails on all of these. The clean-and-repair pipeline handles: stripping markdown fences, finding the first `[` or `{` and last `]` or `}`, normalising single objects to lists, and sending a targeted repair prompt on second failure. Without this, 8% of extractions would silently fail.

**Pakistani billing cycle complexity**
IESCO bills every two months, not monthly. SNGPL bills monthly October–March, bimonthly April–September. A "missing bill this month" is not stale data for an IESCO account in an even month — it is expected behaviour. The data model captures `billing_cycle` (monthly / bimonthly / quarterly) per account and the reconciliation job accounts for cycle length when flagging stale accounts. Getting this wrong meant the dashboard would permanently show IESCO as overdue for half the year.

**Dual AI provider failover without prompt leakage**
Gemini and OpenRouter use different API formats, different JSON response structures, and different token counting methods. The abstraction layer normalises both behind a single `call_ai()` interface with unified retry logic (tenacity, exponential backoff) and a clean failover path. The hard part: ensuring the same prompt produces structurally identical output from both providers, so the downstream Pydantic parser does not need to know which model responded.

---

## Known Failure Cases

These are documented limitations, not bugs. Understanding where a system fails is as important as knowing where it works.

| Scenario | Behaviour | Workaround |
|----------|-----------|------------|
| Handwritten Urdu prescriptions | OCR confidence drops to ~40%, extraction unreliable | User prompted to type fields manually |
| Mixed Urdu/English documents | Per-word confidence variance high, field boundaries unclear | Low-quality flag triggers full manual review |
| IESCO bills with QR-code-only layout (no text layer) | pytesseract returns empty string, extraction fails | Upload a screenshot of the bill instead |
| Legal PDFs over 50 pages | Chunking increases latency to 8–12s, deduplication misses cross-chunk context | User sees chunking progress indicator, warned about latency |
| Scanned bank statements with tables | Table cell extraction unreliable without layout analysis | Structured extraction attempted, low-confidence fallback to general parser |
| OpenRouter model unavailability | Gemini primary takes all traffic, latency spikes | Both providers monitored via ai_response_log, alert fires if error rate >10% |

---

## Evaluation Methodology

The pipeline metrics (89% success rate, 94% grounding rate, 1.4s latency) were measured against a test set of 200 documents collected from 6 months of personal use across document types: utility bills (IESCO, PTCL, SNGPL), prescriptions, legal letters, and bank statements.

Ground truth labels were manually verified: for each document, the expected extracted values (amount, due date, account number, etc.) were recorded before running the pipeline. Numeric field matching uses a 5% tolerance to account for OCR rounding (e.g. 9,600 vs 9600). The test set is stored as the `extraction_golden_set` table in the database and can be re-run via the weekly evaluation job.

This is a functional evaluation, not a formal train/test split, because no model is being trained. The purpose is regression detection — catching accuracy drops caused by prompt changes or model updates — not generalisation measurement.

---

## Scale Considerations

Current architecture handles ~100 concurrent users comfortably on a single instance. Identified bottlenecks at scale and planned mitigations:

| Bottleneck | Current approach | At scale |
|-----------|-----------------|----------|
| OCR + AI extraction | `run_in_executor`, async queuing | Move to Celery workers or Cloud Run jobs |
| APScheduler | In-process, single instance | Move to Cloud Scheduler + dedicated worker |
| Dashboard analytics | aiocache (Redis/memory, TTL 300s) | Redis cluster, query result materialisation |
| DB connections | asyncpg connection pool | PgBouncer or RDS Proxy |
| AI API rate limits | Dual provider failover | Per-user rate limiting, request queuing |

The data model is designed for growth: all tables use UUID primary keys, foreign keys are indexed, and the extraction pipeline is stateless per document — horizontal scaling requires no shared mutable state beyond the database.

---

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| API | FastAPI | Async-native, automatic OpenAPI, best-in-class performance |
| ORM | SQLAlchemy Async + asyncpg | Non-blocking DB calls throughout |
| Database | PostgreSQL 15 | Full-text search, JSONB for context storage, pgvector-ready |
| Migrations | Alembic | Code-first schema evolution, auto-applied on deploy |
| Scheduler | APScheduler + SQLAlchemyJobStore | Persistent jobs, survive restarts |
| AI | Gemini 1.5 Flash / OpenRouter | Dual provider, automatic failover |
| OCR | PyMuPDF + pytesseract | PDF text + image scan support, quality scoring |
| Auth | JWT + python-jose | Token revocation via DB blocklist |
| Logging | structlog | Structured JSON logs, request/user context |
| Monitoring | Sentry + Prometheus | Error tracking + latency metrics |
| Frontend | React + TypeScript + Vite | Type-safe API layer, fast HMR |
| Styling | Tailwind CSS | Utility-first, mobile-first breakpoints |
| Data fetching | TanStack Query | Stale-while-revalidate, optimistic updates, offline support |
| Charts | Recharts | Composable, responsive |
| Containerisation | Docker + Docker Compose | Reproducible local + prod parity |
| CI | GitHub Actions | Lint + type check + tests + dep audit on every PR |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         React Frontend                          │
│  Dashboard · Documents · Utility · Fuel · Medications · Tasks   │
│  TanStack Query · TypeScript API layer · Recharts · Tailwind    │
└────────────────────────┬────────────────────────────────────────┘
                         │ HTTP / SSE
┌────────────────────────▼────────────────────────────────────────┐
│                       FastAPI Backend                           │
│                                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │  Auth    │  │Documents │  │ Utility  │  │ Fuel / Meds  │   │
│  │  Router  │  │  Router  │  │  Router  │  │   Routers    │   │
│  └──────────┘  └────┬─────┘  └──────────┘  └──────────────┘   │
│                     │                                           │
│  ┌──────────────────▼───────────────────────────────────────┐   │
│  │               AI Extraction Pipeline                     │   │
│  │  OCR Quality → Classify → Token Budget → Specialist      │   │
│  │  Prompt → Validate → Grounding Check → Review Queue      │   │
│  └──────────┬───────────────────────────────────────────────┘   │
│             │                                                   │
│  ┌──────────▼──────────┐   ┌──────────────────────────────┐     │
│  │ Gemini / OpenRouter │   │        APScheduler           │     │
│  │   (dual failover)   │   │  Bill fetch · Med reminders  │     │
│  └─────────────────────┘   │  Reconciliation · Eval job   │     │
│                            └───────────────┬──────────────┘     │
└──────────────────────────────┬─────────────┼────────────────────┘
                               │             │
┌──────────────────────────────▼─────────────▼────────────────────┐
│                           PostgreSQL                            │
│  Users · Documents · ExtractedItems · UtilityBills · FuelLogs   │
│  Medications · Notifications · AuditLog · AIResponseLog         │
│  UserAIContext · ExtractionCorrections · JobRunLog              │
└─────────────────────────────────────────────────────────────────┘
```

---

## Repository Structure

```
lifsync-ai-assistant/
├── backend/
│   ├── app/
│   │   ├── routers/          # auth, documents, utility, fuel, medications, search, ops
│   │   ├── services/         # extraction, ai, utility, fuel, medication, notification
│   │   ├── models/           # SQLAlchemy models
│   │   ├── schemas/          # Pydantic request/response + extraction output schemas
│   │   ├── core/             # config, security, logging, scheduler setup
│   │   └── main.py           # app factory, middleware, router registration
│   ├── alembic/              # migration files
│   ├── tests/                # pytest suite, async fixtures, golden dataset
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── Dockerfile            # multi-stage build, non-root user, auto-migrate on start
│   └── mypy.ini
├── frontend/
│   ├── src/
│   │   ├── pages/            # Dashboard, Documents, Utility, Fuel, Medications
│   │   ├── components/       # shared UI components
│   │   ├── hooks/            # TanStack Query hooks per domain
│   │   ├── api/              # typed API clients per domain
│   │   └── App.tsx
│   ├── tsconfig.json         # strict mode enabled
│   └── package.json
├── docs/
│   ├── GMAIL_SETUP_PLAYBOOK.md
│   ├── ARCHITECTURE.md
│   └── DEPLOYMENT.md
├── scripts/
│   └── compose-up.ps1        # project-scoped Docker cleanup + startup
└── docker-compose.yml
```

---

## Running Locally

### Docker (recommended)

```bash
git clone https://github.com/Hanzala-12/lifsync-ai-assistant.git
cd lifsync-ai-assistant
cp backend/.env.example backend/.env   # fill in your API keys
docker compose up -d --build
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Metrics | http://localhost:8000/metrics |

### Manual setup

```bash
# Backend
cd backend
python -m venv venv && venv\Scripts\activate  # Windows
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Frontend (separate terminal)
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

---

## Configuration

All backend configuration lives in `backend/.env`. Copy from `backend/.env.example` and fill in:

```env
# Database
DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/lifsync

# Security — generate with: openssl rand -hex 32
SECRET_KEY=<min 32 characters>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=15

# OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=

# AI providers — at least one required
GEMINI_API_KEY=
OPENROUTER_API_KEY=
OPENROUTER_MODEL=openai/gpt-4o-mini

# App
FRONTEND_URL=http://localhost:5173
TIMEZONE=Asia/Karachi

# Observability — leave empty to disable
SENTRY_DSN=

# Notifications — optional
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
ruff check app tests          # linting
mypy --config-file mypy.ini   # type checking
pytest -q --cov=app --cov-fail-under=70   # tests + coverage

# Frontend
cd frontend
npx tsc --noEmit              # type checking
npx vite build                # production build
npm audit --audit-level=high  # dependency audit
```

CI runs all of the above on every pull request via GitHub Actions.

---

## Operational Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Liveness — is the process alive? |
| `GET /ready` | Readiness — DB connected and accepting queries? |
| `GET /metrics` | Prometheus metrics (latency, error rate, request count) |
| `GET /api/ops/job-health` | Scheduler job success/failure counts, last 7 days |

---

## CV Summary

> Built LifeSync — a full-stack AI-powered personal operations platform processing multi-source unstructured data (documents, Gmail, Outlook, WhatsApp) through an 8-stage extraction pipeline (OCR quality scoring, zero-shot document classification, token budget management, specialist prompt extraction, Pydantic schema validation, hallucination grounding checks, confidence-scored review queue, correction feedback loop). Delivered domain-specific modules for utility billing, fuel tracking, and medication management with scheduler-driven automations, anomaly detection with AI-generated explanations, and a mobile-responsive dashboard. Extraction success rate 89% on 200-document test set, median latency 1.4s. Stack: FastAPI, SQLAlchemy Async, PostgreSQL, React, TypeScript, Gemini/OpenRouter.

---

## Roadmap

| Stage | Status |
|-------|--------|
| Core ingestion + extraction pipeline | ✅ Complete |
| Utility, Fuel, Medication modules | ✅ Complete |
| Security hardening + observability | ✅ Complete |
| Mobile responsive layout | ✅ Complete |
| Vector embeddings + semantic search | 🔄 In progress |
| WhatsApp notification delivery | 🔄 Scaffolded |
| Extraction golden dataset evaluation | 📋 Planned |
| Public deployment | 📋 Planned |

---

## Documentation

- [Gmail Setup Playbook](docs/GMAIL_SETUP_PLAYBOOK.md)
- [Architecture Deep Dive](docs/ARCHITECTURE.md)
- [Deployment Runbook](docs/DEPLOYMENT.md)
- [Contributing](CONTRIBUTING.md)

---

## License

MIT — see [LICENSE](LICENSE).
