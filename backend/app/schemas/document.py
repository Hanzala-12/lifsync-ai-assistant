import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.document import DocumentSource


class DocumentTextRequest(BaseModel):
    title: str
    raw_text: str


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    raw_text: str
    source: DocumentSource
    file_path: str | None
    original_filename: str | None
    ai_processed: bool
    created_at: datetime
    updated_at: datetime
