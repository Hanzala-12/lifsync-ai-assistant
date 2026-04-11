import logging
import uuid
from datetime import datetime, timezone
from typing import Sequence

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.reminder import Reminder
from app.models.extracted_item import ExtractedItem
from app.services.auth_service import AuthService
from app.schemas.reminder import ReminderCreateRequest, ReminderResponse
from app.models.user import User

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/", response_model=list[ReminderResponse])
async def list_reminders(
    unread_only: bool = False,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Sequence[Reminder]:
    logger.info(f"Listing reminders for user {current_user.id}")
    stmt = select(Reminder).where(Reminder.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(Reminder.sent == False)
    stmt = stmt.order_by(Reminder.remind_at.asc())
    
    result = await db.execute(stmt)
    return result.scalars().all()


@router.post("/", response_model=ReminderResponse, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    request: ReminderCreateRequest,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Reminder:
    logger.info(f"Creating reminder for item {request.extracted_item_id}")
    
    # Check if item exists and belongs to user
    stmt = select(ExtractedItem).where(
        ExtractedItem.id == request.extracted_item_id,
        ExtractedItem.user_id == current_user.id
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
        sent=False
    )
    db.add(reminder)
    await db.commit()
    await db.refresh(reminder)
    return reminder


@router.put("/{reminder_id}/read", response_model=ReminderResponse)
async def mark_reminder_read(
    reminder_id: uuid.UUID,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Reminder:
    logger.info(f"Marking reminder {reminder_id} as read for user {current_user.id}")
    stmt = select(Reminder).where(
        Reminder.id == reminder_id, 
        Reminder.user_id == current_user.id
    )
    result = await db.execute(stmt)
    reminder = result.scalar_one_or_none()

    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")

    reminder.sent = True
    reminder.sent_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(reminder)
    
    return reminder


@router.delete("/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder(
    reminder_id: uuid.UUID,
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    logger.info(f"Deleting reminder {reminder_id} for user {current_user.id}")
    stmt = select(Reminder).where(
        Reminder.id == reminder_id, 
        Reminder.user_id == current_user.id
    )
    result = await db.execute(stmt)
    reminder = result.scalar_one_or_none()

    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")

    await db.delete(reminder)
    await db.commit()

    return {"status": "reminders router ready"}
