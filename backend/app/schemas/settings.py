import uuid

from pydantic import BaseModel, ConfigDict, field_validator

ALLOWED_DOCUMENT_TYPES = {
    "utility_bill",
    "medical_report",
    "legal_notice",
    "appointment_notice",
    "general",
}


class NotificationPreferencesResponse(BaseModel):
    in_app_enabled: bool = True
    web_push_enabled: bool
    whatsapp_enabled: bool
    whatsapp_number: str | None


class NotificationPreferencesUpdate(BaseModel):
    web_push_enabled: bool = True
    whatsapp_enabled: bool = False
    whatsapp_number: str | None = None

    @field_validator("whatsapp_number")
    @classmethod
    def normalize_whatsapp_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class KnownSenderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sender_domain: str
    document_type: str


class KnownSenderCreate(BaseModel):
    sender_domain: str
    document_type: str

    @field_validator("sender_domain")
    @classmethod
    def normalize_domain(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not normalized:
            raise ValueError("sender_domain is required")
        if "@" in normalized:
            normalized = normalized.split("@", 1)[1]
        return normalized

    @field_validator("document_type")
    @classmethod
    def validate_document_type(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ALLOWED_DOCUMENT_TYPES:
            raise ValueError(f"document_type must be one of: {', '.join(sorted(ALLOWED_DOCUMENT_TYPES))}")
        return normalized
