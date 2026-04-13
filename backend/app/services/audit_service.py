from __future__ import annotations

import asyncio
import logging
import uuid

from app.database import AsyncSessionLocal
from app.models.audit_log import AuditLog

logger = logging.getLogger(__name__)


async def _write_audit_event(
    *,
    event: str,
    user_id: uuid.UUID | None,
    ip_address: str | None,
    metadata: dict[str, object] | None,
) -> None:
    async with AsyncSessionLocal() as db:
        db.add(
            AuditLog(
                event=event,
                user_id=user_id,
                ip_address=ip_address,
                event_metadata=metadata or {},
            )
        )
        await db.commit()


def enqueue_audit_event(
    *,
    event: str,
    user_id: uuid.UUID | None,
    ip_address: str | None,
    metadata: dict[str, object] | None = None,
) -> None:
    async def _runner() -> None:
        try:
            await _write_audit_event(event=event, user_id=user_id, ip_address=ip_address, metadata=metadata)
        except Exception as exc:
            logger.warning("audit_log_write_failed event=%s error=%s", event, exc)

    asyncio.create_task(_runner())