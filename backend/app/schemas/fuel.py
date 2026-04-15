from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

_ALLOWED_FUEL_TYPES = {"petrol", "diesel", "cng", "electric"}


class VehicleBase(BaseModel):
    name: str
    fuel_type: str
    license_plate: str | None = None

    @field_validator("fuel_type")
    @classmethod
    def validate_fuel_type(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in _ALLOWED_FUEL_TYPES:
            raise ValueError("fuel_type must be one of: petrol, diesel, cng, electric")
        return normalized


class VehicleCreate(VehicleBase):
    pass


class VehicleUpdate(BaseModel):
    name: str | None = None
    fuel_type: str | None = None
    license_plate: str | None = None
    is_active: bool | None = None
    monthly_budget_pkr: float | None = None
    expected_mileage_kmpl: float | None = None
    expected_distance_km: float | None = None

    @field_validator("fuel_type")
    @classmethod
    def validate_fuel_type(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if normalized not in _ALLOWED_FUEL_TYPES:
            raise ValueError("fuel_type must be one of: petrol, diesel, cng, electric")
        return normalized


class VehicleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    name: str
    fuel_type: str
    license_plate: str | None
    monthly_budget_pkr: float | None
    expected_mileage_kmpl: float | None
    expected_distance_km: float | None
    is_active: bool
    created_at: datetime
    updated_at: datetime
    total_logs: int
    last_log_date: date | None
    avg_monthly_spend: float | None


class FuelLogBase(BaseModel):
    vehicle_id: UUID
    log_date: date
    litres: float
    amount_pkr: float
    odometer_km: float | None = None
    notes: str | None = None


class FuelLogCreate(FuelLogBase):
    pass


class FuelLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vehicle_id: UUID
    user_id: UUID
    log_date: date
    litres: float
    amount_pkr: float
    odometer_km: float | None
    price_per_litre: float
    notes: str | None
    created_at: datetime
    efficiency_km_per_litre: float | None


class FuelSummaryResponse(BaseModel):
    total_spend_this_month: float
    total_litres_this_month: float
    avg_price_per_litre_this_month: float
    spend_vs_last_month_pct: float
    anomaly_detected: bool
    anomaly_message: str | None
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FuelChartDataset(BaseModel):
    label: str
    data: list[float]
    vehicle_id: str


class FuelChartResponse(BaseModel):
    labels: list[str]
    datasets: list[FuelChartDataset]
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class VehicleListResponse(BaseModel):
    data: list[VehicleResponse]
    total: int
    page: int
    pages: int
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class FuelLogListResponse(BaseModel):
    data: list[FuelLogResponse]
    total: int
    page: int
    pages: int
    last_synced_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class EfficiencyTrendPoint(BaseModel):
    month: str
    avg_km_per_litre: float

class FuelEfficiencyResponse(BaseModel):
    date: str
    km_per_litre: float
    fill_up_id: UUID
    flagged: bool
