import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.user_known_sender import UserKnownSender
from app.schemas.settings import (
    KnownSenderCreate,
    KnownSenderResponse,
    NotificationPreferencesResponse,
    NotificationPreferencesUpdate,
)
from app.services.auth_service import AuthService
from app.services.notification_service import (
    NotificationChannel,
    notification_channels_from_user,
    serialize_notification_channels,
)

router = APIRouter()


@router.get("/preferences", response_model=NotificationPreferencesResponse)
async def get_notification_preferences(
    user: User = Depends(AuthService.get_current_user),
) -> NotificationPreferencesResponse:
    channels = notification_channels_from_user(user)
    return NotificationPreferencesResponse(
        web_push_enabled=NotificationChannel.web_push in channels,
        whatsapp_enabled=NotificationChannel.whatsapp in channels,
        whatsapp_number=user.whatsapp_number,
    )


@router.patch("/preferences", response_model=NotificationPreferencesResponse)
async def update_notification_preferences(
    payload: NotificationPreferencesUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> NotificationPreferencesResponse:
    channels = [NotificationChannel.in_app]
    if payload.web_push_enabled:
        channels.append(NotificationChannel.web_push)
    if payload.whatsapp_enabled:
        channels.append(NotificationChannel.whatsapp)

    user.notification_channels = serialize_notification_channels(channels)
    user.whatsapp_number = payload.whatsapp_number
    await db.commit()
    await db.refresh(user)

    return NotificationPreferencesResponse(
        web_push_enabled=payload.web_push_enabled,
        whatsapp_enabled=payload.whatsapp_enabled,
        whatsapp_number=user.whatsapp_number,
    )


@router.get("/known-senders", response_model=list[KnownSenderResponse])
async def list_known_senders(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> list[KnownSenderResponse]:
    result = await db.execute(
        select(UserKnownSender)
        .where(UserKnownSender.user_id == user.id)
        .order_by(UserKnownSender.sender_domain.asc())
    )
    return [KnownSenderResponse.model_validate(row) for row in result.scalars().all()]


@router.post("/known-senders", response_model=KnownSenderResponse, status_code=status.HTTP_201_CREATED)
async def create_known_sender(
    payload: KnownSenderCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> KnownSenderResponse:
    existing_result = await db.execute(
        select(UserKnownSender).where(
            UserKnownSender.user_id == user.id,
            UserKnownSender.sender_domain == payload.sender_domain,
        )
    )
    existing = existing_result.scalar_one_or_none()
    if existing is not None:
        existing.document_type = payload.document_type
        await db.commit()
        await db.refresh(existing)
        return KnownSenderResponse.model_validate(existing)

    row = UserKnownSender(
        user_id=user.id,
        sender_domain=payload.sender_domain,
        document_type=payload.document_type,
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Sender domain already exists") from exc

    await db.refresh(row)
    return KnownSenderResponse.model_validate(row)


@router.delete("/known-senders/{sender_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_known_sender(
    sender_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
) -> None:
    result = await db.execute(
        select(UserKnownSender).where(
            UserKnownSender.id == sender_id,
            UserKnownSender.user_id == user.id,
        )
    )
    row = result.scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Known sender not found")

    await db.delete(row)
    await db.commit()
