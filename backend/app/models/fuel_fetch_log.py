import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class FuelFetchLog(Base):
    __tablename__ = "fuel_fetch_logs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    triggered_by: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    source_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    revision_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    petrol_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    diesel_hsd_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    diesel_lsd_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    kerosene_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    lpg_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_1_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_2_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    petrol_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    diesel_hsd_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    diesel_lsd_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    kerosene_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    lpg_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_1_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_2_change: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    warning_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    details_json: Mapped[dict | None] = mapped_column(JSONB(astext_type=Text()), nullable=True)
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow, index=True)
