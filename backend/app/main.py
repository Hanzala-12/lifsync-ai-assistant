import logging
import os

from dotenv import load_dotenv
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import assistant, auth, documents, gmail, items, outlook, push, reminders, replies, reports, search
from app.routers.utility import router as utility_router
from app.services.reminder_service import start_scheduler, stop_scheduler

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting up LifeSync APIs...")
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

frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5175"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(documents.router, prefix="/api/documents", tags=["documents"])
app.include_router(gmail.router, prefix="/api/gmail", tags=["gmail"])
app.include_router(outlook.router, prefix="/api/outlook", tags=["outlook"])
app.include_router(assistant.router, prefix="/api/assistant", tags=["assistant"])
app.include_router(items.router, prefix="/api/items", tags=["items"])
app.include_router(reminders.router, prefix="/api/reminders", tags=["reminders"])
app.include_router(replies.router, prefix="/api/replies", tags=["replies"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])
app.include_router(push.router, prefix="/api/push", tags=["push"])
app.include_router(search.router, prefix="/api/search", tags=["search"])
app.include_router(utility_router, prefix="/api/utility", tags=["utility"])


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
