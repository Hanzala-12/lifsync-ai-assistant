import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.reminder import ReminderChannel, ReminderRecurrencePattern


class ReminderCreateRequest(BaseModel):
    extracted_item_id: uuid.UUID
    remind_at: datetime
    channel: ReminderChannel
    is_recurring: bool = False
    recurrence_pattern: ReminderRecurrencePattern | None = None
    recurrence_interval: int = Field(default=1, ge=1, le=365)


class ReminderSnoozeRequest(BaseModel):
    snooze_minutes: int = Field(ge=1, le=10080)


class ReminderRecurrenceUpdateRequest(BaseModel):
    is_recurring: bool
    recurrence_pattern: ReminderRecurrencePattern | None = None
    recurrence_interval: int = Field(default=1, ge=1, le=365)


class ReminderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    extracted_item_id: uuid.UUID
    user_id: uuid.UUID
    remind_at: datetime
    channel: ReminderChannel
    is_recurring: bool
    recurrence_pattern: ReminderRecurrencePattern | None
    recurrence_interval: int
    snoozed_until: datetime | None
    last_notified_at: datetime | None
    item_title: str | None = None
    sent: bool
    sent_at: datetime | None
    created_at: datetime
    updated_at: datetime
