from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class BaseExtractedItem(BaseModel):
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    source_text: str | None = None


class UtilityBillItem(BaseExtractedItem):
    field: str
    value: str

    @field_validator("field")
    @classmethod
    def validate_field(cls, value: str) -> str:
        known = {
            "provider_name",
            "account_number",
            "billing_period",
            "amount_due",
            "due_date",
            "units_consumed",
            "previous_balance",
            "penalty_or_surcharge",
        }
        normalized = value.strip().lower()
        return normalized if normalized in known else normalized


class MedicalItem(BaseExtractedItem):
    field: str
    value: str
    normal_range: str | None = None
    is_abnormal: bool = False
    action_required: str | None = None


class GeneralTask(BaseExtractedItem):
    title: str = Field(max_length=200)
    description: str | None = None
    due_date: str | None = None
    priority: Literal["critical", "high", "medium", "low"] = "medium"
    category: str = "other"


class ActionableExtractionItem(BaseExtractedItem):
    title: str = Field(min_length=1, max_length=255)
    item_type: Literal["bill", "deadline", "appointment", "renewal", "subscription", "other"] = "other"
    due_date: str | None = None
    amount: float | None = None
    currency: str | None = "PKR"
    entity_name: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=200)
    context_priority: Literal["critical", "high", "medium", "low"] = "medium"
    priority_reason: str | None = Field(default=None, max_length=100)

    @field_validator("due_date")
    @classmethod
    def validate_due_date(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            return None
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", normalized):
            return None
        return normalized

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().upper()
        if len(normalized) != 3:
            return None
        return normalized


class ExtractionResult(BaseModel):
    document_type: str
    items: list[ActionableExtractionItem] = Field(default_factory=list)
    extraction_success: bool = True
    raw_response: str
    parse_errors: list[str] = Field(default_factory=list)
