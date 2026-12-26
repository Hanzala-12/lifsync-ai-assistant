from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.document import Document
from app.models.extracted_item import ExtractedItem
from app.models.reminder import Reminder
from app.models.user import User
from app.models.utility_account import UtilityAccount
from app.services.auth_service import AuthService
from app.services.scrapers.taxonomy import UTILITY_TAXONOMY

router = APIRouter()

_PROVIDER_NAMES = {
    provider["id"]: provider["name"]
    for category in UTILITY_TAXONOMY.values()
    for provider in category["providers"]
}


def _snippet(text: str, needle: str, size: int = 120) -> str:
    plain = (text or "").strip().replace("\n", " ")
    if not plain:
        return ""

    lower_plain = plain.lower()
    lower_needle = needle.lower()
    idx = lower_plain.find(lower_needle)

    if idx < 0:
        return plain[:size]

    start = max(0, idx - (size // 2))
    end = min(len(plain), start + size)
    return plain[start:end]


@router.get("/")
async def global_search(
    q: str = Query(..., min_length=2, max_length=120),
    limit: int = Query(12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Search query must be at least 2 characters.",
        )

    token = f"%{query}%"

    docs_stmt = (
        select(Document)
        .where(
            Document.user_id == user.id,
            Document.deleted_at.is_(None),
            Document.is_vaulted.is_(False),
            or_(
                Document.title.ilike(token),
                Document.raw_text.ilike(token),
            ),
        )
        .order_by(Document.created_at.desc())
        .limit(limit)
    )
    docs_result = await db.execute(docs_stmt)
    docs = docs_result.scalars().all()

    items_stmt = (
        select(ExtractedItem)
        .where(
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
            or_(
                ExtractedItem.title.ilike(token),
                ExtractedItem.description.ilike(token),
                ExtractedItem.entity_name.ilike(token),
            ),
        )
        .order_by(ExtractedItem.due_date.asc().nulls_last(), ExtractedItem.created_at.desc())
        .limit(limit)
    )
    items_result = await db.execute(items_stmt)
    items = items_result.scalars().all()

    reminders_stmt = (
        select(Reminder, ExtractedItem)
        .join(ExtractedItem, Reminder.extracted_item_id == ExtractedItem.id)
        .where(
            Reminder.user_id == user.id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
            or_(
                ExtractedItem.title.ilike(token),
                ExtractedItem.description.ilike(token),
                ExtractedItem.entity_name.ilike(token),
            ),
        )
        .order_by(Reminder.remind_at.asc())
        .limit(limit)
    )
    reminders_result = await db.execute(reminders_stmt)
    reminder_rows = reminders_result.all()

    accounts_stmt = (
        select(UtilityAccount)
        .where(
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
            or_(
                UtilityAccount.provider_id.ilike(token),
                UtilityAccount.reference_number.ilike(token),
                UtilityAccount.nickname.ilike(token),
                UtilityAccount.property_label.ilike(token),
            ),
        )
        .order_by(UtilityAccount.created_at.desc())
        .limit(limit)
    )
    accounts_result = await db.execute(accounts_stmt)
    accounts = accounts_result.scalars().all()

    return {
        "query": query,
        "documents": [
            {
                "id": doc.id,
                "title": doc.title,
                "source": doc.source,
                "created_at": doc.created_at,
                "snippet": _snippet(doc.raw_text, query),
            }
            for doc in docs
        ],
        "items": [
            {
                "id": item.id,
                "title": item.title,
                "item_type": item.item_type,
                "entity_name": item.entity_name,
                "due_date": item.due_date,
                "amount": item.amount,
                "currency": item.currency,
                "final_urgency": item.final_urgency,
                "is_resolved": item.is_resolved,
            }
            for item in items
        ],
        "reminders": [
            {
                "id": reminder.id,
                "extracted_item_id": reminder.extracted_item_id,
                "item_title": item.title,
                "channel": reminder.channel,
                "remind_at": reminder.remind_at,
                "snoozed_until": reminder.snoozed_until,
                "is_recurring": reminder.is_recurring,
                "recurrence_pattern": reminder.recurrence_pattern,
                "recurrence_interval": reminder.recurrence_interval,
                "sent": reminder.sent,
            }
            for reminder, item in reminder_rows
        ],
        "utility_accounts": [
            {
                "id": account.id,
                "category": account.category,
                "provider_id": account.provider_id,
                "provider_name": _PROVIDER_NAMES.get(account.provider_id, account.provider_id),
                "reference_number": account.reference_number,
                "nickname": account.nickname,
                "property_label": account.property_label,
            }
            for account in accounts
        ],
    }
