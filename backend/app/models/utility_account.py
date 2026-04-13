import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.utility_bill import UtilityBill


class UtilityAccount(Base, TimestampMixin):
    __tablename__ = "utility_accounts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    provider_id: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    reference_number: Mapped[str] = mapped_column(String(60), nullable=False)
    nickname: Mapped[str | None] = mapped_column(String(100), nullable=True)
    property_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    billing_cycle: Mapped[str] = mapped_column(String(20), nullable=False, default="monthly", server_default="monthly")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    budget_limit: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    split_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    bills: Mapped[list["UtilityBill"]] = relationship(
        "UtilityBill",
        back_populates="utility_account",
        cascade="all, delete-orphan",
    )
