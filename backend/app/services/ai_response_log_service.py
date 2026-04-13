from __future__ import annotations

import asyncio
import logging
import uuid

from app.database import AsyncSessionLocal
from app.models.ai_response_log import AIResponseLog

logger = logging.getLogger(__name__)


async def _write_ai_response_log(
    *,
    document_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    model_used: str,
    prompt_hash: str,
    raw_response: str,
    parsed_successfully: bool,
    tokens_used: int | None,
    duration_ms: int,
) -> None:
    async with AsyncSessionLocal() as db:
        db.add(
            AIResponseLog(
                document_id=document_id,
                user_id=user_id,
                model_used=model_used,
                prompt_hash=prompt_hash,
                raw_response=raw_response,
                parsed_successfully=parsed_successfully,
                tokens_used=tokens_used,
                duration_ms=max(0, int(duration_ms)),
            )
        )
        await db.commit()


def enqueue_ai_response_log(
    *,
    document_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    model_used: str,
    prompt_hash: str,
    raw_response: str,
    parsed_successfully: bool,
    tokens_used: int | None,
    duration_ms: int,
) -> None:
    async def _runner() -> None:
        try:
            await _write_ai_response_log(
                document_id=document_id,
                user_id=user_id,
                model_used=model_used,
                prompt_hash=prompt_hash,
                raw_response=raw_response,
                parsed_successfully=parsed_successfully,
                tokens_used=tokens_used,
                duration_ms=duration_ms,
            )
        except Exception as exc:
            logger.warning(
                "ai_response_log_write_failed model=%s document_id=%s error=%s",
                model_used,
                document_id,
                exc,
            )

    asyncio.create_task(_runner())
