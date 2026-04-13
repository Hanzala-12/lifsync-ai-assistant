import json
import logging
import os
from pathlib import Path
from uuid import UUID

from dotenv import load_dotenv
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.push_subscription import PushSubscription

try:
    from pywebpush import WebPushException, webpush
except Exception:  # pragma: no cover - optional dependency/runtime import guard
    WebPushException = Exception
    webpush = None

logger = logging.getLogger(__name__)


class PushService:
    @staticmethod
    def _load_env() -> None:
        env_path = Path(__file__).resolve().parents[2] / ".env"
        load_dotenv(dotenv_path=env_path, override=True)

    @staticmethod
    def get_vapid_public_key() -> str:
        PushService._load_env()
        return os.getenv("VAPID_PUBLIC_KEY", "").strip()

    @staticmethod
    def _vapid_private_key() -> str:
        PushService._load_env()
        return os.getenv("VAPID_PRIVATE_KEY", "").strip()

    @staticmethod
    def _vapid_claims() -> dict[str, str]:
        PushService._load_env()
        claims_email = os.getenv("VAPID_CLAIMS_EMAIL", "admin@lifesync.app").strip()
        return {"sub": f"mailto:{claims_email}"}

    @staticmethod
    async def send_user_notification(
        db: AsyncSession,
        user_id: UUID,
        title: str,
        body: str,
        data: dict[str, object] | None = None,
    ) -> None:
        if webpush is None:
            logger.warning("Web push is disabled because pywebpush dependencies are unavailable")
            return

        private_key = PushService._vapid_private_key()
        public_key = PushService.get_vapid_public_key()
        if not private_key or not public_key:
            return

        result = await db.execute(select(PushSubscription).where(PushSubscription.user_id == user_id))
        subscriptions = result.scalars().all()
        if not subscriptions:
            return

        payload = json.dumps(
            {
                "title": title,
                "body": body,
                "icon": "/icon-192.png",
                "badge": "/icon-192.png",
                "data": data or {},
            }
        )

        stale_ids = []
        for sub in subscriptions:
            try:
                webpush(
                    subscription_info={
                        "endpoint": sub.endpoint,
                        "keys": {
                            "p256dh": sub.p256dh,
                            "auth": sub.auth,
                        },
                    },
                    data=payload,
                    vapid_private_key=private_key,
                    vapid_claims=PushService._vapid_claims(),
                )
            except WebPushException as exc:
                status_code = getattr(getattr(exc, "response", None), "status_code", None)
                if status_code in {404, 410}:
                    stale_ids.append(sub.id)
                else:
                    logger.warning(f"Push delivery failed for subscription {sub.id}: {exc}")

        if stale_ids:
            stale_result = await db.execute(select(PushSubscription).where(PushSubscription.id.in_(stale_ids)))
            for stale in stale_result.scalars().all():
                await db.delete(stale)
            await db.flush()
