"""Daily cap on AI-backed requests, so sign-ups cannot drain the owner's API key."""

import os
from datetime import datetime, timezone

from fastapi import Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.ai_usage import AIUsage
from app.models.user import User
from app.services.auth_service import AuthService

QUOTA_MARKER = "quota"


def _limit(name: str, default: int) -> int:
    """0 or less means unlimited."""
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


async def enforce_ai_quota(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> None:
    if user.email.lower() == os.getenv("ADMIN_EMAIL", "").strip().lower():
        return

    day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    used = select(func.count()).select_from(AIUsage).where(
        AIUsage.model == QUOTA_MARKER, AIUsage.created_at >= day_start
    )
    per_user = _limit("AI_DAILY_LIMIT_PER_USER", 20)
    if per_user > 0 and (await db.scalar(used.where(AIUsage.user_id == user.id)) or 0) >= per_user:
        raise HTTPException(status_code=429, detail="You have reached today's AI limit. Try again tomorrow.")
    total = _limit("AI_DAILY_LIMIT_TOTAL", 200)
    if total > 0 and (await db.scalar(used) or 0) >= total:
        raise HTTPException(status_code=429, detail="This server has reached today's AI limit. Try again tomorrow.")

    db.add(AIUsage(user_id=user.id, model=QUOTA_MARKER, endpoint="quota", created_at=datetime.now(timezone.utc)))
    await db.commit()
