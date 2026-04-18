import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.extracted_item import ExtractedItem
    from app.models.extraction_correction import ExtractionCorrection
    from app.models.user import User


class DocumentSource(str, enum.Enum):
    upload = "upload"
    email = "email"
    manual = "manual"
    gmail = "gmail"
    outlook = "outlook"
    whatsapp = "whatsapp"


class DocumentType(str, enum.Enum):
    utility_bill = "utility_bill"
    medical_report = "medical_report"
    legal_notice = "legal_notice"
    appointment_notice = "appointment_notice"
    general = "general"


class Document(Base, TimestampMixin):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[DocumentSource] = mapped_column(Enum(DocumentSource, name="document_source"), nullable=False)
    document_type: Mapped[str] = mapped_column(String(40), nullable=False, default="general", server_default="general")
    file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    file_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    is_vaulted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    ai_processed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    extraction_status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending", server_default="pending")
    processing_step: Mapped[str | None] = mapped_column(String(20), nullable=True)
    extraction_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    auto_link_attempted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    auto_link_result: Mapped[str | None] = mapped_column(String(50), nullable=True)
    auto_link_account_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("utility_accounts.id", ondelete="SET NULL"), nullable=True)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    token_estimate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    chunk_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ocr_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    ocr_quality: Mapped[str | None] = mapped_column(String(16), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)

    user: Mapped["User"] = relationship(back_populates="documents")
    extracted_items: Mapped[list["ExtractedItem"]] = relationship(back_populates="document", cascade="all, delete-orphan")
    corrections: Mapped[list["ExtractionCorrection"]] = relationship(back_populates="document")
