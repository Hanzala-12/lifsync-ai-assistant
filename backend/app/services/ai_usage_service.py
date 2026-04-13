from __future__ import annotations

import asyncio
import logging
import uuid

from app.database import AsyncSessionLocal
from app.models.ai_usage import AIUsage

logger = logging.getLogger(__name__)


async def _write_ai_usage(
    *,
    user_id: uuid.UUID | None,
    model: str,
    endpoint: str,
    prompt_tokens: int,
    completion_tokens: int,
) -> None:
    async with AsyncSessionLocal() as db:
        db.add(
            AIUsage(
                user_id=user_id,
                model=model,
                endpoint=endpoint,
                prompt_tokens=max(0, int(prompt_tokens)),
                completion_tokens=max(0, int(completion_tokens)),
            )
        )
        await db.commit()


def enqueue_ai_usage(
    *,
    user_id: uuid.UUID | None,
    model: str,
    endpoint: str,
    prompt_tokens: int,
    completion_tokens: int,
) -> None:
    async def _runner() -> None:
        try:
            await _write_ai_usage(
                user_id=user_id,
                model=model,
                endpoint=endpoint,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
            )
        except Exception as exc:
            logger.warning("ai_usage_write_failed model=%s endpoint=%s error=%s", model, endpoint, exc)

    asyncio.create_task(_runner())