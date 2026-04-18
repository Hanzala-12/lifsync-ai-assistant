import enum
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Date, DateTime, Enum, Float, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.document import Document
    from app.models.extraction_correction import ExtractionCorrection
    from app.models.reminder import Reminder
    from app.models.sent_reply import SentReply
    from app.models.user import User


class ItemType(str, enum.Enum):
    bill = "bill"
    utility_bill = "utility_bill"
    deadline = "deadline"
    appointment = "appointment"
    renewal = "renewal"
    subscription = "subscription"
    other = "other"


class UrgencyLevel(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    overdue = "overdue"


class ContextPriority(str, enum.Enum):
    critical = "critical"
    high = "high"
    medium = "medium"
    low = "low"


class FinalUrgency(str, enum.Enum):
    overdue = "overdue"
    high = "high"
    medium = "medium"
    low = "low"


class ExtractedItem(Base, TimestampMixin):
    __tablename__ = "extracted_items"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    item_type: Mapped[ItemType] = mapped_column(Enum(ItemType, name="item_type"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="PKR", server_default="PKR")
    entity_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    urgency: Mapped[UrgencyLevel] = mapped_column(Enum(UrgencyLevel, name="urgency_level"), nullable=False)
    context_priority: Mapped[str] = mapped_column(String(16), nullable=False, default="medium", server_default="medium")
    priority_reason: Mapped[str | None] = mapped_column(String(100), nullable=True)
    final_urgency: Mapped[str] = mapped_column(String(16), nullable=False, default="low", server_default="low")
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.5, server_default="0.5")
    source_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_grounded: Mapped[bool | None] = mapped_column(Boolean, nullable=True, default=True, server_default="true")
    grounding_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    duplicate_of: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("extracted_items.id", ondelete="SET NULL"), nullable=True)
    is_resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false", index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    utility_account_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("utility_accounts.id", ondelete="SET NULL"), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    document: Mapped["Document"] = relationship(back_populates="extracted_items")
    user: Mapped["User"] = relationship(back_populates="extracted_items")
    reminders: Mapped[list["Reminder"]] = relationship(back_populates="extracted_item", cascade="all, delete-orphan")
    sent_replies: Mapped[list["SentReply"]] = relationship(back_populates="extracted_item", cascade="all, delete-orphan")
    corrections: Mapped[list["ExtractionCorrection"]] = relationship(back_populates="extracted_item", cascade="all, delete-orphan")
    duplicate_parent: Mapped["ExtractedItem | None"] = relationship(remote_side=[id], foreign_keys=[duplicate_of])

    @staticmethod
    def normalize_context_priority(value: str | None) -> str:
        normalized = (value or "").strip().lower()
        if normalized in {
            ContextPriority.critical.value,
            ContextPriority.high.value,
            ContextPriority.medium.value,
            ContextPriority.low.value,
        }:
            return normalized
        return ContextPriority.medium.value

    @staticmethod
    def _parse_due_date(due_date: date | str | None) -> date | None:
        if isinstance(due_date, date):
            return due_date
        if isinstance(due_date, str) and due_date:
            try:
                return datetime.strptime(due_date, "%Y-%m-%d").date()
            except ValueError:
                return None
        return None

    @classmethod
    def compute_final_urgency(
        cls,
        context_priority: str | None,
        due_date: date | str | None,
    ) -> str:
        context = cls.normalize_context_priority(context_priority)
        due = cls._parse_due_date(due_date)
        today = datetime.now(timezone.utc).date()

        if context == ContextPriority.critical.value:
            return FinalUrgency.overdue.value

        if due and due < today:
            return FinalUrgency.overdue.value

        if context == ContextPriority.high.value and due:
            if (due - today).days <= 7:
                return FinalUrgency.high.value
            return FinalUrgency.medium.value

        if due:
            days_until_due = (due - today).days
            if days_until_due <= 3:
                return FinalUrgency.high.value
            if days_until_due <= 7:
                return FinalUrgency.medium.value

        return FinalUrgency.low.value
