import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import NotificationListResponse, NotificationResponse
from app.services.auth_service import AuthService

router = APIRouter()


@router.get("/", response_model=NotificationListResponse)
async def list_notifications(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> NotificationListResponse:
    offset = (page - 1) * limit

    total_result = await db.execute(select(func.count()).select_from(Notification).where(Notification.user_id == user.id))
    total = int(total_result.scalar() or 0)

    unread_result = await db.execute(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
    )
    unread_count = int(unread_result.scalar() or 0)

    stmt = (
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.read_at.is_(None).desc(), Notification.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    return NotificationListResponse(
        items=[NotificationResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        limit=limit,
        unread_count=unread_count,
    )


@router.patch("/read-all")
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> dict[str, int]:
    now = datetime.now(timezone.utc)
    stmt = select(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    result = await db.execute(stmt)
    rows = result.scalars().all()

    for row in rows:
        row.read_at = now

    await db.commit()
    return {"updated": len(rows)}


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
async def mark_notification_read(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> NotificationResponse:
    stmt = select(Notification).where(Notification.id == notification_id, Notification.user_id == user.id)
    result = await db.execute(stmt)
    notification = result.scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")

    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(notification)

    return NotificationResponse.model_validate(notification)
