import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.utility_account import UtilityAccount


class UtilityBill(Base):
    __tablename__ = "utility_bills"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    utility_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("utility_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    billing_month: Mapped[str] = mapped_column(String(20), nullable=False)
    billing_month_key: Mapped[str] = mapped_column(String(7), nullable=False, index=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    issue_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    payable_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    after_due_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    units_consumed: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bill_status: Mapped[str] = mapped_column(String(20), nullable=False, default="new", server_default="new")
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_amount_pkr: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    anomaly_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_data: Mapped[dict | None] = mapped_column(JSONB(astext_type=Text()), nullable=True)
    notification_sent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="scraper", server_default="scraper")
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="SET NULL"),
        nullable=True,
    )
    extracted_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("extracted_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=datetime.utcnow)

    utility_account: Mapped["UtilityAccount"] = relationship("UtilityAccount", back_populates="bills")
