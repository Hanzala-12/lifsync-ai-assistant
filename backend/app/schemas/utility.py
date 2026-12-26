from __future__ import annotations

from datetime import date, datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

from app.services.scrapers.taxonomy import ALL_PROVIDER_IDS, PROVIDER_TO_CATEGORY


class UtilityAccountCreate(BaseModel):
    category: str
    provider_id: str
    reference_number: str
    nickname: Optional[str] = None
    property_label: Optional[str] = None
    billing_cycle: Optional[str] = None
    budget_limit: Optional[float] = None
    split_count: int = 1

    @field_validator("provider_id")
    @classmethod
    def validate_provider(cls, v: str) -> str:
        provider = v.upper().strip()
        if provider not in ALL_PROVIDER_IDS:
            raise ValueError(f"Unknown provider_id: {v}")
        return provider

    @model_validator(mode="after")
    def validate_category(self):
        expected = PROVIDER_TO_CATEGORY.get(self.provider_id)
        if expected and self.category != expected:
            raise ValueError(f"Provider {self.provider_id} belongs to category '{expected}', not '{self.category}'")
        return self

    @field_validator("reference_number")
    @classmethod
    def clean_ref(cls, v: str) -> str:
        cleaned = v.strip()
        if not (5 <= len(cleaned) <= 60):
            raise ValueError("Reference number must be 5-60 characters")
        return cleaned

    @field_validator("budget_limit")
    @classmethod
    def positive_budget(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v <= 0:
            raise ValueError("Budget limit must be greater than 0")
        if v is not None and v >= 100_000_000:
            raise ValueError("Budget limit is too large")
        return v

    @field_validator("split_count")
    @classmethod
    def valid_split_count(cls, v: int) -> int:
        if not (1 <= v <= 20):
            raise ValueError("split_count must be between 1 and 20")
        return v

    @field_validator("billing_cycle")
    @classmethod
    def valid_billing_cycle(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        normalized = v.strip().lower()
        if normalized not in {"monthly", "bimonthly", "quarterly"}:
            raise ValueError("billing_cycle must be one of: monthly, bimonthly, quarterly")
        return normalized


class UtilityAccountUpdate(BaseModel):
    nickname: Optional[str] = None
    property_label: Optional[str] = None
    billing_cycle: Optional[str] = None
    budget_limit: Optional[float] = None
    split_count: Optional[int] = None
    is_active: Optional[bool] = None

    @field_validator("budget_limit")
    @classmethod
    def positive_budget(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v <= 0:
            raise ValueError("Budget limit must be greater than 0")
        if v is not None and v >= 100_000_000:
            raise ValueError("Budget limit is too large")
        return v

    @field_validator("split_count")
    @classmethod
    def valid_split_count(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and not (1 <= v <= 20):
            raise ValueError("split_count must be between 1 and 20")
        return v

    @field_validator("billing_cycle")
    @classmethod
    def valid_billing_cycle(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        normalized = v.strip().lower()
        if normalized not in {"monthly", "bimonthly", "quarterly"}:
            raise ValueError("billing_cycle must be one of: monthly, bimonthly, quarterly")
        return normalized


class BillResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    billing_month: str
    billing_month_key: str
    due_date: Optional[date]
    issue_date: Optional[date]
    payable_amount: Optional[float]
    after_due_amount: Optional[float]
    units_consumed: Optional[int]
    customer_name: Optional[str]
    bill_source_url: Optional[str]
    bill_status: str
    new_bill: bool
    split_share: Optional[float]
    paid_at: Optional[datetime]
    paid_amount_pkr: Optional[float]
    anomaly_detected: bool = False
    anomaly_explanation: Optional[str]
    fetched_at: datetime


class UtilityAccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    category: str
    provider_id: str
    provider_name: str
    provider_region: str
    reference_number: str
    nickname: Optional[str]
    property_label: Optional[str]
    billing_cycle: str
    is_active: bool
    budget_limit: Optional[float]
    split_count: int
    last_checked_at: Optional[datetime]
    latest_bill: Optional[BillResponse]


class ManualFetchResponse(BaseModel):
    success: bool
    new_bill: bool
    bill: Optional[BillResponse] = None
    error: Optional[str] = None


class BillComparisonItem(BaseModel):
    billing_month_key: str
    billing_month: str
    payable_amount: Optional[float]
    units_consumed: Optional[int]
    pct_change_amount: Optional[float]
    pct_change_units: Optional[float]


class UtilityBillMarkPaidRequest(BaseModel):
    paid_at: Optional[datetime] = None
    paid_amount_pkr: Optional[float] = None
