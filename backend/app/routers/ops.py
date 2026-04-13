from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from typing_extensions import TypedDict

from app.database import get_db
from app.models.job_run_log import JobRunLog
from app.models.user import User
from app.services.auth_service import AuthService

router = APIRouter()


class _JobHealthAggregate(TypedDict):
    job_name: str
    success: int
    failure: int
    total_duration_ms: int
    runs: int


class _JobHealthRow(TypedDict):
    job_name: str
    success: int
    failure: int
    avg_duration_ms: int


class _JobHealthResponse(TypedDict):
    window_days: int
    jobs: list[_JobHealthRow]


def _admin_email() -> str:
    return os.getenv("ADMIN_EMAIL", "admin@lifesync.app").strip().lower()


@router.get("/job-health")
async def job_health(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> _JobHealthResponse:
    if user.email.strip().lower() != _admin_email():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")

    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    result = await db.execute(select(JobRunLog).where(JobRunLog.ran_at >= cutoff).order_by(JobRunLog.job_name.asc()))
    rows = result.scalars().all()

    grouped: dict[str, _JobHealthAggregate] = {}
    for row in rows:
        slot = grouped.setdefault(
            row.job_name,
            {
                "job_name": row.job_name,
                "success": 0,
                "failure": 0,
                "total_duration_ms": 0,
                "runs": 0,
            },
        )
        slot["success" if row.status == "success" else "failure"] += 1
        slot["total_duration_ms"] += int(row.duration_ms)
        slot["runs"] += 1

    payload: list[_JobHealthRow] = []
    for _, slot in grouped.items():
        runs = int(slot["runs"])
        avg = int(slot["total_duration_ms"] / runs) if runs > 0 else 0
        payload.append(
            {
                "job_name": slot["job_name"],
                "success": int(slot["success"]),
                "failure": int(slot["failure"]),
                "avg_duration_ms": avg,
            }
        )

    return {"window_days": 7, "jobs": payload}