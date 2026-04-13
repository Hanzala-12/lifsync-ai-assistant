import logging
from enum import Enum
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification, NotificationType
from app.models.user import User
from app.services.push_service import PushService
from app.services.whatsapp_service import WhatsAppService

logger = logging.getLogger(__name__)


class NotificationChannel(str, Enum):
    in_app = "in_app"
    web_push = "web_push"
    whatsapp = "whatsapp"


def notification_channels_from_user(user: User | None) -> list[NotificationChannel]:
    if user is None:
        return [NotificationChannel.in_app, NotificationChannel.web_push]

    raw = (user.notification_channels or "").strip()
    values = [part.strip().lower() for part in raw.split(",") if part.strip()]
    channels: list[NotificationChannel] = [NotificationChannel.in_app]

    for value in values:
        try:
            channel = NotificationChannel(value)
        except ValueError:
            continue
        if channel not in channels:
            channels.append(channel)

    if NotificationChannel.in_app not in channels:
        channels.insert(0, NotificationChannel.in_app)
    return channels


def serialize_notification_channels(channels: list[NotificationChannel]) -> str:
    ordered: list[str] = []
    for channel in [NotificationChannel.in_app, NotificationChannel.web_push, NotificationChannel.whatsapp]:
        if channel in channels and channel.value not in ordered:
            ordered.append(channel.value)
    return ",".join(ordered)


async def send_notification(
    *,
    db: AsyncSession,
    user_id: UUID,
    title: str,
    body: str,
    notification_type: NotificationType = NotificationType.system,
    channels: list[NotificationChannel] | None = None,
    data: dict[str, object] | None = None,
    whatsapp_phone: str | None = None,
) -> dict[str, str]:
    requested_channels = channels
    user: User | None = None
    if requested_channels is None:
        user = await db.get(User, user_id)
        requested_channels = notification_channels_from_user(user)
    if user is None:
        user = await db.get(User, user_id)

    results: dict[str, str] = {}

    notification = Notification(
        user_id=user_id,
        title=title,
        body=body,
        type=notification_type,
    )
    db.add(notification)
    await db.flush()
    results[NotificationChannel.in_app.value] = "created"

    if NotificationChannel.web_push in requested_channels:
        try:
            await PushService.send_user_notification(
                db=db,
                user_id=user_id,
                title=title,
                body=body,
                data=data,
            )
            results[NotificationChannel.web_push.value] = "sent"
        except Exception as exc:  # pragma: no cover - delivery failures should not block in-app creation
            logger.warning("Web push delivery failed for user=%s: %s", user_id, exc)
            results[NotificationChannel.web_push.value] = "failed"

    resolved_whatsapp_phone = whatsapp_phone or (user.whatsapp_number if user is not None else None)

    if NotificationChannel.whatsapp in requested_channels:
        if not resolved_whatsapp_phone:
            logger.warning("WhatsApp delivery skipped for user=%s because no phone number was provided", user_id)
            results[NotificationChannel.whatsapp.value] = "missing-phone"
        else:
            delivered = await WhatsAppService.send_whatsapp(resolved_whatsapp_phone, body)
            results[NotificationChannel.whatsapp.value] = "sent" if delivered else "skipped"

    logger.info(
        "Notification dispatched notification_id=%s user_id=%s type=%s channels=%s results=%s",
        notification.id,
        user_id,
        notification_type.value,
        [channel.value for channel in requested_channels],
        results,
    )
    return results
