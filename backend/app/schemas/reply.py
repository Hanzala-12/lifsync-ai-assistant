import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.sent_reply import SentViaChannel


class ReplyDraftRequest(BaseModel):
    extracted_item_id: uuid.UUID


class ReplyDraftResponse(BaseModel):
    subject: str
    body: str


class ReplySendRequest(BaseModel):
    extracted_item_id: uuid.UUID
    to_email: EmailStr
    subject: str = Field(min_length=1, max_length=255)
    body: str = Field(min_length=1)
    channel: Literal["gmail", "outlook"]
    confirm_and_send: bool


class ReplySendResponse(BaseModel):
    sent: bool
    message: str
    subject: str
    body: str
    reply_id: uuid.UUID | None = None


class SentReplyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    extracted_item_id: uuid.UUID
    to_email: str
    subject: str
    body: str
    sent_via: SentViaChannel
    sent_at: datetime
    draft_shown_at: datetime
    created_at: datetime
