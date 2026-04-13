from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.push_subscription import PushSubscription
from app.models.user import User
from app.services.auth_service import AuthService
from app.services.push_service import PushService

router = APIRouter()


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscribeRequest(BaseModel):
    endpoint: str
    keys: PushKeys


class PushUnsubscribeRequest(BaseModel):
    endpoint: str


@router.get("/vapid-public-key")
async def get_vapid_public_key():
    key = PushService.get_vapid_public_key()
    if not key:
        raise HTTPException(status_code=500, detail="Push notifications are not configured")
    return {"public_key": key}


@router.post("/subscribe")
async def subscribe_push(
    request: PushSubscribeRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(PushSubscription).where(
            PushSubscription.user_id == user.id,
            PushSubscription.endpoint == request.endpoint,
        )
    )
    subscription = result.scalar_one_or_none()
    if subscription is None:
        subscription = PushSubscription(
            user_id=user.id,
            endpoint=request.endpoint,
            p256dh=request.keys.p256dh,
            auth=request.keys.auth,
        )
        db.add(subscription)
    else:
        subscription.p256dh = request.keys.p256dh
        subscription.auth = request.keys.auth

    await db.commit()
    return {"subscribed": True}


@router.delete("/unsubscribe")
async def unsubscribe_push(
    request: PushUnsubscribeRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(PushSubscription).where(
            PushSubscription.user_id == user.id,
            PushSubscription.endpoint == request.endpoint,
        )
    )
    subscription = result.scalar_one_or_none()
    if subscription:
        await db.delete(subscription)
        await db.commit()
    return {"subscribed": False}
