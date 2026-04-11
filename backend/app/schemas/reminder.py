import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.reminder import ReminderChannel


class ReminderCreateRequest(BaseModel):
    extracted_item_id: uuid.UUID
    remind_at: datetime
    channel: ReminderChannel


class ReminderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    extracted_item_id: uuid.UUID
    user_id: uuid.UUID
    remind_at: datetime
    channel: ReminderChannel
    sent: bool
    sent_at: datetime | None
    created_at: datetime
    updated_at: datetime
