import logging
import os
from contextlib import asynccontextmanager
from uuid import uuid4

import sentry_sdk
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from prometheus_fastapi_instrumentator import Instrumentator
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from structlog.contextvars import bind_contextvars, clear_contextvars

from app.core.env_validation import validate_required_env_vars
import app.core.ssrf_patch
from app.core.logging import configure_logging
from app.core.rate_limit import limiter
from app.database import get_db
from app.routers import (
    assistant,
    auth,
    dashboard,
    demo,
    documents,
    fuel,
    gmail,
    groceries,
    items,
    medication,
    notifications,
    ops,
    outlook,
    push,
    reminders,
    replies,
    reports,
    search,
    settings,
    usage,
    vault,
)
from app.routers.utility import router as utility_router

from app.services.auth_service import validate_auth_settings
from app.services.reminder_service import start_scheduler, stop_scheduler

load_dotenv()

if dsn := os.getenv("SENTRY_DSN"):
    sentry_sdk.init(dsn=dsn, traces_sample_rate=0.1, environment=os.getenv("ENV", "development"))

configure_logging()
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting up LifeSync APIs...")
    validate_required_env_vars()
    validate_auth_settings()
    start_scheduler()
    yield
    # Shutdown
    logger.info("Shutting down APIs...")
    stop_scheduler()

app = FastAPI(
    title="LifeSync API",
    version="0.1.0",
    lifespan=lifespan,
)
app.state.limiter = limiter
async def _custom_rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"detail": "Too many requests. Please wait before trying again."},
    )

app.add_exception_handler(RateLimitExceeded, _custom_rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = uuid4().hex
    clear_contextvars()
    bind_contextvars(request_id=request_id)
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response

def _allowed_frontend_origins() -> list[str]:
    raw = os.getenv("FRONTEND_URL", "http://localhost:5173")
    # FRONTEND_URL may carry a path (GitHub Pages); CORS needs only scheme://host
    origins = ["/".join(o.strip().split("/")[:3]) for o in raw.split(",") if o.strip()]
    extra = os.getenv("EXTRA_CORS_ORIGINS", "https://localhost")  # Android app
    origins += [origin.strip() for origin in extra.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_frontend_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if os.getenv("METRICS_ENABLED", "true").strip().lower() == "true":
    Instrumentator().instrument(app).expose(app, endpoint="/metrics")


@app.middleware("http")
async def metrics_auth_middleware(request: Request, call_next):
    metrics_token = os.getenv("METRICS_BEARER_TOKEN", "").strip()
    if metrics_token and request.url.path == "/metrics":
        expected = f"Bearer {metrics_token}"
        if request.headers.get("Authorization") != expected:
            return JSONResponse(status_code=401, content={"detail": "Unauthorized"})
    return await call_next(request)

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(vault.router, prefix="/api/vault", tags=["vault"])
app.include_router(documents.router, prefix="/api/documents", tags=["documents"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["dashboard"])
app.include_router(demo.router, prefix="/api/demo", tags=["demo"])
app.include_router(gmail.router, prefix="/api/gmail", tags=["gmail"])
app.include_router(outlook.router, prefix="/api/outlook", tags=["outlook"])
app.include_router(assistant.router, prefix="/api/assistant", tags=["assistant"])
app.include_router(items.router, prefix="/api/items", tags=["items"])
app.include_router(reminders.router, prefix="/api/reminders", tags=["reminders"])
app.include_router(replies.router, prefix="/api/replies", tags=["replies"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])
app.include_router(push.router, prefix="/api/push", tags=["push"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])
app.include_router(search.router, prefix="/api/search", tags=["search"])
app.include_router(settings.router, prefix="/api/settings", tags=["settings"])
app.include_router(utility_router, prefix="/api/utility", tags=["utility"])
app.include_router(fuel.router, prefix="/api/fuel", tags=["fuel"])
app.include_router(medication.router, prefix="/api/medications", tags=["medications"])
app.include_router(groceries.router, prefix="/api/groceries", tags=["groceries"])
app.include_router(ops.router, prefix="/api/ops", tags=["ops"])
app.include_router(usage.router, prefix="/api/usage", tags=["usage"])



@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready", include_in_schema=False)
async def readiness(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    try:
        await db.execute(text("SELECT 1"))
        return {"status": "ready", "db": "ok"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"DB unavailable: {exc}") from exc


