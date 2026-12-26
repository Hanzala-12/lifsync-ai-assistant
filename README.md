# LifeSync

**AI-powered personal operations platform for life admin automation.**

LifeSync converts unstructured personal admin — paper bills, emails, prescriptions, fuel receipts — into structured, tracked, and actionable workflows. It ingests documents and emails, classifies them, extracts structured data using a multi-stage AI pipeline, and surfaces everything through a unified dashboard with reminders, anomaly alerts, and domain-specific trackers.

> Built for real-world use in Pakistan: PKT-aware scheduling, bimonthly IESCO billing cycles, PKR currency formatting, and WhatsApp-first notification delivery.

---

## Download the phone app

**[Download page](https://hanzala-12.github.io/lifsync-ai-assistant/)** · [Android APK](https://github.com/Hanzala-12/lifsync-ai-assistant/releases/download/phone-latest/lifesync.apk) · [Try it in your browser](https://hanzala-12.github.io/lifsync-ai-assistant/demo/)

The phone app keeps its data on your phone and needs no server. Its code is on the [`phone-storage`](https://github.com/Hanzala-12/lifsync-ai-assistant/tree/phone-storage) branch. The rest of this README describes the server version.

## Live Demo

Deploy to Railway, Render, or Fly.io — your `docker-compose.yml` works directly. Once deployed, replace this line with your live URL. Demo mode seeds a full month of realistic data in one click — no sign-up required.

> **Running locally:** `docker compose up -d --build` — frontend at http://localhost:5173

---

## What it solves

Managing personal admin in Pakistan means dealing with utility bills from IESCO, PTCL, and SNGPL arriving as physical mail or low-quality phone scans, prescription refills that are easy to miss, fuel spend with no visibility into efficiency or trends, and task deadlines buried in email threads. LifeSync automates all of it: scan or forward a document, and the AI extracts what matters, routes it to the right tracker, and reminds you before deadlines.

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

> Numbers from local testing on manually labeled documents. See [Evaluation Methodology](#evaluation-methodology) for how these were measured.

---

## Features

**Dashboard** — "Needs Attention" section (overdue first, then due-soon), anomaly alerts with AI-generated explanations, module summary cards, one-click demo data seed.

**Document Ingestion** — PDF/PNG/JPG/TIFF upload (MIME-validated, 10MB cap), Gmail OAuth sync with sender domain routing, SHA-256 duplicate detection, streaming SSE progress indicator, bulk confirm/reject review UI.

**Utility Bill Tracker** — IESCO (bimonthly), PTCL, SNGPL, water account management, daily scheduler fetch, mark-as-paid workflow, anomaly detection (>20% above 3-month average), 6-month comparison charts, CSV/PDF export.

**Fuel Log Tracker** — vehicle management, fill-up logging (litres, PKR, odometer), km/litre efficiency trends, monthly spend anomaly detection.*   **Current Fuel Prices (Live)** — Scrapes real-time fuel prices (Petrol, HSD, Kerosene, LPG) dynamically from Pakistan State Oil (`psopk.com`) and caches them directly in the dashboard.
**Medication Tracker** — prescription management, refill due dates (days_supply − 3 day buffer), OK/Due Soon/Overdue status badges, idempotent refill reminders via APScheduler.

**Notification System** — in-app notification center (always-reliable baseline), email delivery with per-channel failure logging, WhatsApp Business API scaffold.

---

## Engineering Highlights

**Async-first backend**
FastAPI + SQLAlchemy Async + asyncpg throughout. CPU-bound OCR runs in `run_in_executor` — zero event loop blocking.

**Dual AI provider with automatic failover**
Gemini primary, OpenRouter secondary. Tenacity retry (3 attempts, exponential backoff) before failover. Dual provider was a practical necessity: Gemini rate-limits aggressively on the free tier, making OpenRouter failover essential for uninterrupted local testing and demo use.

**Complete observability**
structlog with `request_id` and `user_id` bound per request. Sentry error tracking. Prometheus metrics via `prometheus-fastapi-instrumentator`. AI response log table capturing raw response, tokens used, and parse success for every extraction — the primary debugging tool for pipeline issues.

**Production-safe background jobs**
SQLAlchemyJobStore — jobs survive restarts. Idempotency guards on all write-side jobs. `misfire_grace_time=3600` for missed windows. Job run log table (name, status, duration_ms, error_message) per execution.

**Data integrity**
Soft delete with undo (`deleted_at` column, 5-second frontend undo toast). Alembic migration-driven schema evolution. `alembic upgrade head` runs automatically in the Dockerfile CMD — zero manual steps on deploy.

**Security**
JWT with token revocation blocklist (`jti` → `token_blocklist`). Rate limiting via slowapi. File uploads MIME-validated from bytes (not filename extension), 10MB cap. OAuth state CSRF nonce. CORS locked to `FRONTEND_URL`. Dependency vulnerability scanning in CI (`pip-audit` + `npm audit`).

**Frontend**
React + TypeScript with TanStack Query. Stale-while-revalidate caching, offline banner, data freshness indicators. Mobile responsive: bottom tab nav, card-list tables, full-screen modals at 390px.

---

## Hard Problems Solved

**Hallucination in financial documents**
LLMs confidently invent bill amounts and due dates when OCR text is ambiguous. The grounding check (stage 6) verifies every extracted value against source text using string matching and numeric variant normalisation (9600 = 9,600 = PKR9600 = Rs.9600). Ungrounded values are flagged, confidence is capped at 0.40, and they are never auto-accepted.

**Idempotency in scheduled billing workflows**
APScheduler jobs can misfire on restart or deployment. A bill fetch job that runs twice must not create duplicate records or send duplicate reminders. Solution: `reminder_sent` flag per fill record, SHA-256 document hash checked before extraction, and `misfire_grace_time=3600` so missed jobs still fire once but never twice.

**The JSON repair loop**
LLMs sometimes return markdown-fenced JSON, prose before the array, a dict where a list is expected, or trailing commas. A naive `json.loads()` fails on all of these. The repair pipeline strips fences, finds the first `[` or `{` and last `]` or `}`, normalises single objects to lists, and sends a targeted repair prompt on second failure. Without this, 8% of extractions would silently fail.

**Pakistani billing cycle complexity**
IESCO bills every two months. SNGPL bills monthly October–March, bimonthly April–September. A missing bill in an even month is expected behaviour for IESCO, not stale data. The data model captures `billing_cycle` per account and the reconciliation job accounts for cycle length when flagging stale accounts.

**Dual AI provider failover without prompt leakage**
Gemini and OpenRouter use different API formats and JSON response structures. The abstraction layer normalises both behind a single `call_ai()` interface so the downstream Pydantic parser never needs to know which model responded.

---

## Known Failure Cases

| Scenario | Behaviour | Workaround |
|----------|-----------|------------|
| Handwritten Urdu prescriptions | OCR confidence ~40%, extraction unreliable | User prompted to type fields manually |
| Mixed Urdu/English documents | Per-word confidence variance high, field boundaries unclear | Low-quality flag triggers full manual review |
| IESCO bills with QR-code-only layout | pytesseract returns empty string | Upload a screenshot of the bill instead |
| Legal PDFs over 50 pages | Chunking increases latency to 8–12s | Progress indicator shown, user warned |
| Scanned bank statements with tables | Table cell extraction unreliable | Low-confidence fallback to general parser |
| OpenRouter unavailability | Gemini takes all traffic, latency spikes | Error rate monitored via `ai_response_log`, alert fires at >10% |

---

## Evaluation Methodology

Pipeline metrics were measured against 200 documents collected from personal use over 6 months: utility bills (IESCO, PTCL, SNGPL), prescriptions, legal letters, and bank statements. Ground truth values were manually recorded before running the pipeline. Numeric field matching uses a 5% tolerance for OCR rounding (e.g. 9,600 vs 9600).

The test set lives in the `extraction_golden_set` database table and is re-run weekly by an APScheduler job that alerts when accuracy drops more than 5% week-over-week. This is a regression detection setup, not a generalisation measurement — no model is being trained.

---

## Scale Considerations

Current architecture is comfortable at ~100 concurrent users on a single instance. Identified bottlenecks at scale:

| Bottleneck | Current | At scale |
|-----------|---------|----------|
| OCR + AI extraction | `run_in_executor`, async | Celery workers or Cloud Run jobs |
| APScheduler | In-process, single instance | Cloud Scheduler + dedicated worker |
| Dashboard analytics | aiocache (Redis/memory, TTL 300s) | Redis cluster, materialised query results |
| DB connections | asyncpg pool | PgBouncer or RDS Proxy |
| AI API rate limits | Dual provider failover | Per-user queuing |

All tables use UUID primary keys with indexed foreign keys. The extraction pipeline is stateless per document — horizontal scaling adds no shared mutable state beyond the database.

---

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| API | FastAPI | Async-native, automatic OpenAPI |
| ORM | SQLAlchemy Async + asyncpg | Non-blocking DB calls throughout |
| Database | PostgreSQL 15 | Full-text search, JSONB, pgvector-ready |
| Migrations | Alembic | Code-first schema, auto-applied on deploy |
| Scheduler | APScheduler + SQLAlchemyJobStore | Persistent jobs, survive restarts |
| AI | Gemini 1.5 Flash / OpenRouter | Dual provider, automatic failover |
| OCR | PyMuPDF + pytesseract | PDF text + scan support, quality scoring |
| Auth | JWT + python-jose | Token revocation via DB blocklist |
| Logging | structlog | Structured JSON, request/user context |
| Monitoring | Sentry + Prometheus | Error tracking + latency metrics |
| Frontend | React + TypeScript + Vite | Type-safe API layer |
| Styling | Tailwind CSS | Utility-first, mobile-first |
| Data fetching | TanStack Query | Stale-while-revalidate, optimistic updates |
| Charts | Recharts | Composable, responsive |
| Containers | Docker + Docker Compose | Local + prod parity |
| CI | GitHub Actions | Lint + types + tests + dep audit on every PR |

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                       React Frontend                         │
│  Dashboard · Documents · Utility · Fuel · Medications        │
│  TanStack Query · TypeScript API layer · Recharts · Tailwind │
└───────────────────────┬──────────────────────────────────────┘
                        │ HTTP / SSE
┌───────────────────────▼──────────────────────────────────────┐
│                     FastAPI Backend                          │
│                                                              │
│  Auth · Documents · Utility · Fuel · Medications · Search    │
│                                                              │
│  ┌───────────────────────────────────────────────────────┐   │
│  │             AI Extraction Pipeline                    │   │
│  │  OCR Quality → Classify → Token Budget → Specialist   │   │
│  │  Prompt → Validate → Grounding Check → Review Queue   │   │
│  └──────────────┬────────────────────────────────────────┘   │
│                 │                                            │
│  ┌──────────────▼──────────┐  ┌───────────────────────────┐  │
│  │  Gemini / OpenRouter    │  │       APScheduler         │  │
│  │   (dual failover)       │  │  Bill · Meds · Reconcile  │  │
│  └─────────────────────────┘  └──────────────┬────────────┘  │
└──────────────────────────────────┬────────────┼──────────────┘
                                   │            │
┌──────────────────────────────────▼────────────▼──────────────┐
│                        PostgreSQL                            │
│  Users · Documents · ExtractedItems · UtilityBills           │
│  FuelLogs · Medications · Notifications · AuditLog           │
│  AIResponseLog · UserAIContext · ExtractionCorrections       │
└──────────────────────────────────────────────────────────────┘
```

---

## Repository Structure

```
lifsync-ai-assistant/
├── backend/
│   ├── app/
│   │   ├── routers/       # auth, documents, utility, fuel, medications, search, ops
│   │   ├── services/      # extraction, ai, utility, fuel, medication, notification
│   │   ├── models/        # SQLAlchemy models
│   │   ├── schemas/       # Pydantic request/response + extraction output schemas
│   │   ├── core/          # config, security, logging, scheduler
│   │   └── main.py        # app factory, middleware, router registration
│   ├── alembic/           # migration files
│   ├── tests/             # pytest suite, async fixtures, golden dataset
│   ├── Dockerfile         # multi-stage build, non-root user, auto-migrate on start
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── src/
│   │   ├── pages/         # Dashboard, Documents, Utility, Fuel, Medications
│   │   ├── components/    # shared UI components
│   │   ├── hooks/         # TanStack Query hooks per domain
│   │   └── api/           # typed API clients per domain
│   └── tsconfig.json      # strict mode enabled
├── docs/
│   ├── GMAIL_SETUP_PLAYBOOK.md
│   ├── ARCHITECTURE.md
│   └── DEPLOYMENT.md
├── scripts/
│   └── compose-up.ps1     # project-scoped Docker cleanup + startup
└── docker-compose.yml
```

---

## Running Locally

### Docker (recommended)

```bash
git clone https://github.com/Hanzala-12/lifsync-ai-assistant.git
cd lifsync-ai-assistant
cp backend/.env.example backend/.env
# Fill in at minimum: GEMINI_API_KEY or OPENROUTER_API_KEY
docker compose up -d --build
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API docs | http://localhost:8000/docs |
| Metrics | http://localhost:8000/metrics |

### Manual setup

```bash
# Backend
cd backend
python -m venv venv && venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Frontend (new terminal)
cd frontend && npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

---

## Configuration

Copy `backend/.env.example` to `backend/.env`. Required variables:

```env
DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/lifsync
SECRET_KEY=<generate: openssl rand -hex 32>
FRONTEND_URL=http://localhost:5173
TIMEZONE=Asia/Karachi

# At least one AI provider required
GEMINI_API_KEY=
OPENROUTER_API_KEY=

# OAuth — needed for Gmail/Outlook sync
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=

# Optional
SENTRY_DSN=
WHATSAPP_TOKEN=
```

Full reference in `backend/.env.example`.

---

## Quality Gates

```bash
# Backend
cd backend && pip install -r requirements-dev.txt
ruff check app tests
mypy --config-file mypy.ini
pytest -q --cov=app --cov-fail-under=70

# Frontend
cd frontend
npx tsc --noEmit
npx vite build
npm audit --audit-level=high
```

CI runs all of the above on every pull request via GitHub Actions.

---

## Operational Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Liveness |
| `GET /ready` | Readiness + DB connectivity |
| `GET /metrics` | Prometheus (latency, error rate, request count) |
| `GET /api/ops/job-health` | Scheduler job success/failure counts, last 7 days |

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
| Public deployment | 🔄 In progress |

---

## Documentation

- [Gmail Setup Playbook](docs/GMAIL_SETUP_PLAYBOOK.md)
- [Architecture Deep Dive](docs/ARCHITECTURE.md)
- [Deployment Runbook](docs/DEPLOYMENT.md)
- [Contributing](CONTRIBUTING.md)

---

## License

MIT — see [LICENSE](LICENSE).
