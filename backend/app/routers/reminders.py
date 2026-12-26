import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.reminder import Reminder
from app.models.user import User
from app.schemas.reminder import (
    ReminderCreateRequest,
    ReminderRecurrenceUpdateRequest,
    ReminderResponse,
    ReminderSnoozeRequest,
)
from app.services.auth_service import AuthService
from app.services.reminder_service import compute_next_occurrence

logger = logging.getLogger(__name__)
router = APIRouter()


def _serialize_reminder(reminder: Reminder) -> dict:
    return {
        "id": reminder.id,
        "extracted_item_id": reminder.extracted_item_id,
        "user_id": reminder.user_id,
        "remind_at": reminder.remind_at,
        "channel": reminder.channel,
        "is_recurring": reminder.is_recurring,
        "recurrence_pattern": reminder.recurrence_pattern,
        "recurrence_interval": reminder.recurrence_interval,
        "snoozed_until": reminder.snoozed_until,
        "last_notified_at": reminder.last_notified_at,
        "item_title": reminder.extracted_item.title if reminder.extracted_item else None,
        "sent": reminder.sent,
        "sent_at": reminder.sent_at,
        "created_at": reminder.created_at,
        "updated_at": reminder.updated_at,
    }


async def _fetch_reminder_or_404(
    reminder_id: uuid.UUID,
    current_user: User,
    db: AsyncSession,
) -> Reminder:
    stmt = (
        select(Reminder)
        .join(ExtractedItem, Reminder.extracted_item_id == ExtractedItem.id)
        .options(selectinload(Reminder.extracted_item))
        .where(
            Reminder.id == reminder_id,
            Reminder.user_id == current_user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    reminder = result.scalar_one_or_none()
    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")
    return reminder


@router.get("/", response_model=dict[str, object])
async def list_reminders(
    unread_only: bool = False,
    upcoming: bool = False,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    logger.info(f"Listing reminders for user {current_user.id}")
    now = datetime.now(timezone.utc)
    stmt = (
        select(Reminder)
        .join(ExtractedItem, Reminder.extracted_item_id == ExtractedItem.id)
        .options(selectinload(Reminder.extracted_item))
        .where(Reminder.user_id == current_user.id, ExtractedItem.deleted_at.is_(None))
    )

    if unread_only:
        stmt = stmt.where(
            Reminder.sent.is_(False),
            func.coalesce(Reminder.snoozed_until, Reminder.remind_at) <= now,
        )
    if upcoming:
        stmt = stmt.where(Reminder.sent.is_(False), func.coalesce(Reminder.snoozed_until, Reminder.remind_at) > now)
    offset = (page - 1) * limit
    total_stmt = select(func.count()).select_from(Reminder).where(Reminder.user_id == current_user.id)
    if unread_only:
        total_stmt = total_stmt.where(
            Reminder.sent.is_(False),
            func.coalesce(Reminder.snoozed_until, Reminder.remind_at) <= now,
        )

    stmt = (
        stmt.order_by(func.coalesce(Reminder.snoozed_until, Reminder.remind_at).asc())
        .offset(offset)
        .limit(limit)
    )
    
    result = await db.execute(stmt)
    total_result = await db.execute(total_stmt)
    reminders = result.scalars().all()
    return {
        "items": [_serialize_reminder(reminder) for reminder in reminders],
        "page": page,
        "limit": limit,
        "total": int(total_result.scalar_one() or 0),
        "last_synced_at": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/", response_model=ReminderResponse, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    request: ReminderCreateRequest,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Reminder:
    logger.info(f"Creating reminder for item {request.extracted_item_id}")

    if request.is_recurring and request.recurrence_pattern is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="recurrence_pattern is required when is_recurring is true",
        )
    
    # Check if item exists and belongs to user
    stmt = select(ExtractedItem).where(
        ExtractedItem.id == request.extracted_item_id,
        ExtractedItem.user_id == current_user.id,
        ExtractedItem.deleted_at.is_(None),
    )
    result = await db.execute(stmt)
    item = result.scalar_one_or_none()
    
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Item not found or access denied."
        )

    reminder = Reminder(
        user_id=current_user.id,
        extracted_item_id=request.extracted_item_id,
        remind_at=request.remind_at,
        channel=request.channel,
        is_recurring=request.is_recurring,
        recurrence_pattern=request.recurrence_pattern,
        recurrence_interval=request.recurrence_interval,
        sent=False,
    )
    db.add(reminder)
    await db.commit()
    reminder.extracted_item = item
    await db.refresh(reminder)
    return _serialize_reminder(reminder)


@router.put("/{reminder_id}/read", response_model=ReminderResponse)
async def mark_reminder_read(
    reminder_id: uuid.UUID,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Reminder:
    logger.info(f"Marking reminder {reminder_id} as read for user {current_user.id}")
    reminder = await _fetch_reminder_or_404(reminder_id, current_user, db)

    now = datetime.now(timezone.utc)
    if reminder.is_recurring and reminder.recurrence_pattern is not None:
        next_occurrence = compute_next_occurrence(reminder, now)
        if next_occurrence is not None:
            reminder.remind_at = next_occurrence
        reminder.snoozed_until = None
        reminder.last_notified_at = None
        reminder.sent = False
        reminder.sent_at = now
    else:
        reminder.sent = True
        reminder.sent_at = now

    await db.commit()
    await db.refresh(reminder)
    
    return _serialize_reminder(reminder)


@router.patch("/{reminder_id}/snooze", response_model=ReminderResponse)
async def snooze_reminder(
    reminder_id: uuid.UUID,
    request: ReminderSnoozeRequest,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReminderResponse:
    reminder = await _fetch_reminder_or_404(reminder_id, current_user, db)

    now = datetime.now(timezone.utc)
    reminder.snoozed_until = now + timedelta(minutes=request.snooze_minutes)
    reminder.sent = False
    reminder.sent_at = None
    reminder.last_notified_at = None

    await db.commit()
    await db.refresh(reminder)
    return _serialize_reminder(reminder)


@router.patch("/{reminder_id}/recurrence", response_model=ReminderResponse)
async def update_recurrence(
    reminder_id: uuid.UUID,
    request: ReminderRecurrenceUpdateRequest,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReminderResponse:
    reminder = await _fetch_reminder_or_404(reminder_id, current_user, db)

    if request.is_recurring and request.recurrence_pattern is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="recurrence_pattern is required when is_recurring is true",
        )

    reminder.is_recurring = request.is_recurring
    if request.is_recurring:
        reminder.recurrence_pattern = request.recurrence_pattern
        reminder.recurrence_interval = request.recurrence_interval
    else:
        reminder.recurrence_pattern = None
        reminder.recurrence_interval = 1

    reminder.last_notified_at = None
    await db.commit()
    await db.refresh(reminder)
    return _serialize_reminder(reminder)


@router.delete("/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder(
    reminder_id: uuid.UUID,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    logger.info(f"Deleting reminder {reminder_id} for user {current_user.id}")
    reminder = await _fetch_reminder_or_404(reminder_id, current_user, db)

    await db.delete(reminder)
    await db.commit()
