import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.document import Document
    from app.models.extracted_item import ExtractedItem
    from app.models.extraction_correction import ExtractionCorrection
    from app.models.fuel_log import FuelLog
    from app.models.medication import Medication
    from app.models.medication_fill import MedicationFill
    from app.models.monthly_report import MonthlyReport
    from app.models.notification import Notification
    from app.models.push_subscription import PushSubscription
    from app.models.reminder import Reminder
    from app.models.sent_reply import SentReply
    from app.models.user_ai_context import UserAIContext
    from app.models.user_known_sender import UserKnownSender
    from app.models.vehicle import Vehicle


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    vault_password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    gmail_access_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    gmail_refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    gmail_connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outlook_access_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    outlook_refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    outlook_connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notification_channels: Mapped[str] = mapped_column(Text, nullable=False, default="in_app,web_push", server_default="in_app,web_push")
    whatsapp_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    anomaly_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)

    documents: Mapped[list["Document"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    ai_context: Mapped["UserAIContext | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    known_senders: Mapped[list["UserKnownSender"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    extraction_corrections: Mapped[list["ExtractionCorrection"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    extracted_items: Mapped[list["ExtractedItem"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    reminders: Mapped[list["Reminder"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    notifications: Mapped[list["Notification"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    sent_replies: Mapped[list["SentReply"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    monthly_reports: Mapped[list["MonthlyReport"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    push_subscriptions: Mapped[list["PushSubscription"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    vehicles: Mapped[list["Vehicle"]] = relationship(cascade="all, delete-orphan")
    fuel_logs: Mapped[list["FuelLog"]] = relationship(cascade="all, delete-orphan")
    medications: Mapped[list["Medication"]] = relationship(cascade="all, delete-orphan")
    medication_fills: Mapped[list["MedicationFill"]] = relationship(cascade="all, delete-orphan")
