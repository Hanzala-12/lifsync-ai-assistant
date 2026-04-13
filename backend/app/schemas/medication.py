from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

_ALLOWED_FREQUENCIES = {
    "once_daily",
    "twice_daily",
    "three_times_daily",
    "weekly",
    "as_needed",
    "other",
}


class MedicationBase(BaseModel):
    name: str
    dosage: str
    frequency: str
    quantity_per_fill: int
    days_supply: int
    cost_per_fill_pkr: float | None = None
    pharmacy_name: str | None = None
    notes: str | None = None

    @field_validator("frequency")
    @classmethod
    def validate_frequency(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in _ALLOWED_FREQUENCIES:
            raise ValueError(
                "frequency must be one of: once_daily, twice_daily, three_times_daily, weekly, as_needed, other"
            )
        return normalized


class MedicationCreate(MedicationBase):
    pass


class MedicationUpdate(BaseModel):
    name: str | None = None
    dosage: str | None = None
    frequency: str | None = None
    quantity_per_fill: int | None = None
    days_supply: int | None = None
    cost_per_fill_pkr: float | None = None
    pharmacy_name: str | None = None
    notes: str | None = None
    is_active: bool | None = None

    @field_validator("frequency")
    @classmethod
    def validate_frequency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if normalized not in _ALLOWED_FREQUENCIES:
            raise ValueError(
                "frequency must be one of: once_daily, twice_daily, three_times_daily, weekly, as_needed, other"
            )
        return normalized


class MedicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    name: str
    dosage: str
    frequency: str
    quantity_per_fill: int
    days_supply: int
    cost_per_fill_pkr: float | None
    pharmacy_name: str | None
    notes: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime
    next_refill_date: date | None
    days_until_refill: int | None
    refill_status: str
    total_fills: int
    avg_cost_per_fill: float | None


class FillBase(BaseModel):
    medication_id: UUID
    fill_date: date
    cost_pkr: float | None = None
    quantity: int
    days_supply: int
    pharmacy_name: str | None = None
    notes: str | None = None


class FillCreate(FillBase):
    pass


class FillResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    medication_id: UUID
    user_id: UUID
    fill_date: date
    cost_pkr: float | None
    quantity: int
    days_supply: int
    next_refill_date: date
    pharmacy_name: str | None
    notes: str | None
    reminder_sent: bool
    created_at: datetime


class MedicationSummaryResponse(BaseModel):
    total_monthly_spend_pkr: float
    active_medications_count: int
    due_for_refill_count: int
    overdue_count: int
    spend_this_month_pkr: float
    spend_last_month_pkr: float
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class MedicationChartDataset(BaseModel):
    label: str
    data: list[float]
    medication_id: str


class MedicationChartResponse(BaseModel):
    labels: list[str]
    datasets: list[MedicationChartDataset]
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class MedicationListResponse(BaseModel):
    data: list[MedicationResponse]
    total: int
    page: int
    pages: int
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FillListResponse(BaseModel):
    data: list[FillResponse]
    total: int
    page: int
    pages: int
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class DueMedicationItem(BaseModel):
    medication_id: UUID
    name: str
    dosage: str
    next_refill_date: date
    days_until_refill: int


class DueMedicationListResponse(BaseModel):
    data: list[DueMedicationItem]
    total: int
    page: int
    pages: int
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
