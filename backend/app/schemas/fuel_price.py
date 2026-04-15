from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class FuelPriceMatrix(BaseModel):
    petrol_price: float | None = None
    diesel_hsd_price: float | None = None
    diesel_lsd_price: float | None = None
    kerosene_price: float | None = None
    lpg_price: float | None = None
    cng_region_1_price: float | None = None
    cng_region_2_price: float | None = None


class FuelPriceChangeMatrix(BaseModel):
    petrol_change: float | None = None
    diesel_hsd_change: float | None = None
    diesel_lsd_change: float | None = None
    kerosene_change: float | None = None
    lpg_change: float | None = None
    cng_region_1_change: float | None = None
    cng_region_2_change: float | None = None


class FuelPriceCurrentResponse(FuelPriceMatrix):
    revision_date: date
    source_name: str
    source_url: str | None
    fetched_at: datetime
    next_revision_date: date
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FuelPriceHistoryEntry(FuelPriceMatrix, FuelPriceChangeMatrix):
    id: UUID
    revision_date: date
    source_name: str
    triggered_by: str
    fetched_at: datetime


class FuelPriceHistoryResponse(BaseModel):
    items: list[FuelPriceHistoryEntry]
    page: int
    limit: int
    total: int
    has_more: bool
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FuelFetchStep(BaseModel):
    source: str
    status: Literal["started", "success", "failed", "skipped"]
    message: str


class FuelPriceFetchResponse(BaseModel):
    status: Literal["saved", "pending_confirmation", "failed", "discarded"]
    message: str
    log_id: UUID | None = None
    revision_date: date | None = None
    petrol_price: float | None = None
    diesel_hsd_price: float | None = None
    diesel_lsd_price: float | None = None
    kerosene_price: float | None = None
    lpg_price: float | None = None
    cng_region_1_price: float | None = None
    cng_region_2_price: float | None = None
    petrol_change: float | None = None
    diesel_hsd_change: float | None = None
    diesel_lsd_change: float | None = None
    kerosene_change: float | None = None
    lpg_change: float | None = None
    cng_region_1_change: float | None = None
    cng_region_2_change: float | None = None
    source_name: str | None = None
    source_url: str | None = None
    warning: str | None = None
    steps: list[FuelFetchStep] = Field(default_factory=list)
    current: FuelPriceCurrentResponse | None = None


class FuelFetchLogEntry(FuelPriceMatrix, FuelPriceChangeMatrix):
    id: UUID
    triggered_by: str
    status: str
    source_name: str | None
    source_url: str | None
    revision_date: date | None
    warning_text: str | None
    requires_confirmation: bool
    details: list[FuelFetchStep] = Field(default_factory=list)
    created_at: datetime
