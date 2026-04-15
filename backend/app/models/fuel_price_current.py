import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, Numeric, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class FuelPriceCurrent(Base):
    __tablename__ = "fuel_prices_current"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    revision_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    petrol_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    diesel_hsd_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    diesel_lsd_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    kerosene_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    lpg_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_1_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    cng_region_2_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    source_name: Mapped[str] = mapped_column(String(120), nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow)
