import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.extracted_item import ItemType, UrgencyLevel


class ItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    user_id: uuid.UUID
    item_type: ItemType
    title: str
    description: str | None
    due_date: date | None
    amount: Decimal | None
    currency: str
    entity_name: str | None
    urgency: UrgencyLevel
    context_priority: str
    priority_reason: str | None
    final_urgency: str
    confidence: float
    source_text: str | None
    is_grounded: bool | None
    grounding_reason: str | None
    requires_confirmation: bool
    confirmed_at: datetime | None
    is_duplicate: bool
    duplicate_of: uuid.UUID | None
    is_resolved: bool
    resolved_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ItemUpdateRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    due_date: date | None = None
    amount: Decimal | None = None
    currency: str | None = None
    entity_name: str | None = None
    is_duplicate: bool | None = None
    duplicate_of: uuid.UUID | None = None
    is_resolved: bool | None = None


class BulkItemsRequest(BaseModel):
    item_ids: list[uuid.UUID] = Field(min_length=1)


class BulkDueDateRequest(BaseModel):
    item_ids: list[uuid.UUID] = Field(min_length=1)
    due_date: date | None = None


class BulkActionResponse(BaseModel):
    updated: int
    item_ids: list[uuid.UUID]
