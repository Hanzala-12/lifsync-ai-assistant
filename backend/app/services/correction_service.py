from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.extracted_item import ExtractedItem
from app.models.extraction_correction import ExtractionCorrection

TRACKED_CORRECTION_FIELDS = {"title", "description", "due_date", "amount", "currency", "entity_name"}


def _serialize_value(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    return str(value)


async def record_extraction_corrections(
    db: AsyncSession,
    user_id: UUID,
    item: ExtractedItem,
    update_data: dict[str, Any],
) -> int:
    written = 0
    for field_name in TRACKED_CORRECTION_FIELDS:
        if field_name not in update_data:
            continue

        previous_raw = getattr(item, field_name, None)
        next_raw = update_data[field_name]
        previous = _serialize_value(previous_raw)
        next_value = _serialize_value(next_raw)
        if previous == next_value:
            continue

        db.add(
            ExtractionCorrection(
                user_id=user_id,
                extracted_item_id=item.id,
                document_id=item.document_id,
                field_name=field_name,
                old_value=previous,
                new_value=next_value,
            )
        )
        written += 1

    return written


async def build_correction_examples_prefix(db: AsyncSession, user_id: UUID | None, limit: int = 5) -> str:
    if user_id is None:
        return ""

    stmt = (
        select(ExtractionCorrection)
        .where(ExtractionCorrection.user_id == user_id)
        .order_by(desc(ExtractionCorrection.created_at))
        .limit(max(1, min(limit, 10)))
    )
    result = await db.execute(stmt)
    rows = result.scalars().all()
    if not rows:
        return ""

    examples = [
        f"- {row.field_name}: '{row.old_value or 'null'}' -> '{row.new_value or 'null'}'"
        for row in rows
    ]

    return (
        "Recent user corrections (few-shot guidance; follow only when supported by source text):\n"
        + "\n".join(examples)
    )