import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.fuel_log import FuelLog


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    fuel_type: Mapped[str] = mapped_column(String(20), nullable=False)
    license_plate: Mapped[str | None] = mapped_column(String(20), nullable=True)
    monthly_budget_pkr: Mapped[float | None] = mapped_column(nullable=True)
    expected_mileage_kmpl: Mapped[float | None] = mapped_column(nullable=True)
    expected_distance_km: Mapped[float | None] = mapped_column(nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    fuel_logs: Mapped[list["FuelLog"]] = relationship("FuelLog", back_populates="vehicle", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"Vehicle(id={self.id}, user_id={self.user_id}, name={self.name!r}, fuel_type={self.fuel_type!r})"
