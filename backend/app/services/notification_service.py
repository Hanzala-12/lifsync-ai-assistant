import logging
from enum import Enum
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification, NotificationType
from app.services.push_service import PushService
from app.services.whatsapp_service import WhatsAppService

logger = logging.getLogger(__name__)


class NotificationChannel(str, Enum):
    in_app = "in_app"
    web_push = "web_push"
    whatsapp = "whatsapp"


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
    requested_channels = channels or [NotificationChannel.in_app, NotificationChannel.web_push]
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

    if NotificationChannel.whatsapp in requested_channels:
        if not whatsapp_phone:
            logger.warning("WhatsApp delivery skipped for user=%s because no phone number was provided", user_id)
            results[NotificationChannel.whatsapp.value] = "missing-phone"
        else:
            delivered = await WhatsAppService.send_whatsapp(whatsapp_phone, body)
            results[NotificationChannel.whatsapp.value] = "sent" if delivered else "skipped"

    logger.info(
        "Notification dispatched user_id=%s type=%s channels=%s results=%s",
        user_id,
        notification_type.value,
        [channel.value for channel in requested_channels],
        results,
    )
    return results
