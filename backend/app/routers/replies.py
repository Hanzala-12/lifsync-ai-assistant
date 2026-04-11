from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.sent_reply import SentReply
from app.models.user import User
from app.schemas.reply import (
    ReplyDraftRequest,
    ReplyDraftResponse,
    ReplySendRequest,
    ReplySendResponse,
    SentReplyResponse,
)
from app.services.auth_service import AuthService
from app.services.reply_service import ReplyService

router = APIRouter()


@router.post("/draft", response_model=ReplyDraftResponse)
async def generate_reply_draft(
    request: ReplyDraftRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    draft = await ReplyService.generate_draft(db, request.extracted_item_id, user.id)
    return draft


@router.post("/send", response_model=ReplySendResponse)
async def send_reply(
    request: ReplySendRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    if not request.confirm_and_send:
        draft = await ReplyService.generate_draft(db, request.extracted_item_id, user.id)
        return {
            "sent": False,
            "message": "Draft generated. Confirm and send to deliver this reply.",
            "subject": draft["subject"],
            "body": draft["body"],
            "reply_id": None,
        }

    sent = await ReplyService.send_reply(
        db=db,
        item_id=request.extracted_item_id,
        user=user,
        to_email=str(request.to_email),
        subject=request.subject,
        body=request.body,
        channel=request.channel,
    )

    return {
        "sent": True,
        "message": f"Reply sent via {request.channel.capitalize()}",
        "subject": request.subject,
        "body": request.body,
        "reply_id": sent.id,
    }


@router.get("/", response_model=list[SentReplyResponse])
async def list_sent_replies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(SentReply)
        .where(SentReply.user_id == user.id)
        .order_by(SentReply.sent_at.desc())
    )
    return result.scalars().all()
