import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

try:
    import magic
except Exception:  # pragma: no cover - runtime fallback
    magic = None
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.document import Document, DocumentSource
from app.models.extracted_item import ExtractedItem, ItemType, UrgencyLevel
from app.models.reminder import Reminder, ReminderChannel
from app.models.user import User
from app.schemas.document import DocumentResponse, DocumentTextRequest
from app.services.ai_service import AIService
from app.services.auth_service import AuthService
from app.services.nlp_service import NLPService
from app.services.ocr_service import OCRService
from app.services.whatsapp_service import WhatsAppService

logger = logging.getLogger(__name__)
router = APIRouter()

ALLOWED_UPLOAD_MIME_TYPES = {"application/pdf", "image/png", "image/jpeg", "image/tiff"}
MAX_UPLOAD_SIZE_BYTES = 10_485_760


def _detect_upload_mime(sniff_bytes: bytes) -> str:
    if magic is not None:
        return str(magic.from_buffer(sniff_bytes, mime=True))

    if sniff_bytes.startswith(b"%PDF"):
        return "application/pdf"
    if sniff_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if sniff_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if sniff_bytes.startswith((b"II*\x00", b"MM\x00*")):
        return "image/tiff"
    return "application/octet-stream"

def parse_due_date(due_date_str: str | None) -> date | None:
    if not due_date_str:
        return None
    try:
        return datetime.strptime(due_date_str, "%Y-%m-%d").date()
    except ValueError:
        return None

async def process_document_logic(
    db: AsyncSession,
    user: User,
    doc_title: str,
    raw_text: str,
    source: DocumentSource,
    original_filename: str | None = None
) -> dict:
    
    # NLP hints
    hints = NLPService.extract_hints(raw_text)

    # Gemini extraction
    items = await AIService.extract_actionable_items(
        raw_text,
        hints,
        user_id=user.id,
        endpoint=f"documents.{source.value}",
    )

    # DB persistence
    new_doc = Document(
        user_id=user.id,
        title=doc_title,
        raw_text=raw_text,
        source=source,
        original_filename=original_filename,
        ai_processed=True,
    )
    db.add(new_doc)
    await db.flush()

    for item in items:
        due_date = parse_due_date(item.get("due_date"))
        final_urgency = ExtractedItem.compute_final_urgency(
            context_priority=item.get("context_priority"),
            due_date=due_date,
        )
        legacy_urgency = UrgencyLevel(final_urgency)
        context_priority = ExtractedItem.normalize_context_priority(item.get("context_priority"))
        priority_reason = item.get("priority_reason")
        if isinstance(priority_reason, str):
            priority_reason = priority_reason.strip()[:100]
        else:
            priority_reason = None

        amount_val = item.get("amount")
        if amount_val is not None:
             amount_val = Decimal(str(amount_val))

        new_item = ExtractedItem(
            document_id=new_doc.id,
            user_id=user.id,
            item_type=ItemType(item.get("item_type", "other")),
            title=item.get("title", "Untitled Item"),
            description=item.get("description"),
            due_date=due_date,
            amount=amount_val,
            currency=item.get("currency") or "PKR",
            entity_name=item.get("entity_name"),
            urgency=legacy_urgency,
            context_priority=context_priority,
            priority_reason=priority_reason,
            final_urgency=final_urgency,
        )
        db.add(new_item)
        await db.flush()
        await AIService.flag_duplicate_item(db, new_item)
        await db.flush()

        if due_date:
            # Reminder 2 days before due date at 9 AM UTC
            remind_at = datetime(due_date.year, due_date.month, due_date.day, 9, 0, tzinfo=timezone.utc) - timedelta(days=2)
            
            # Avoid scheduling in the past
            if remind_at < datetime.now(timezone.utc):
                remind_at = datetime.now(timezone.utc) + timedelta(minutes=5)
                
            reminder = Reminder(
                extracted_item_id=new_item.id,
                user_id=user.id,
                remind_at=remind_at,
                channel=ReminderChannel.in_app,
            )
            db.add(reminder)
            
    await db.commit()
    await db.refresh(new_doc)
    return {"message": "Processed successfully", "document_id": str(new_doc.id), "items_extracted": len(items)}


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    try:
        await file.seek(0, 2)
        upload_size = file.file.tell()
        await file.seek(0)
        if upload_size > MAX_UPLOAD_SIZE_BYTES:
            raise HTTPException(status_code=413, detail="File too large")

        sniff_bytes = await file.read(2048)
        detected_mime = _detect_upload_mime(sniff_bytes)
        await file.seek(0)
        if detected_mime not in ALLOWED_UPLOAD_MIME_TYPES:
            raise HTTPException(status_code=415, detail="Unsupported file type")

        content = await file.read()
        raw_text = OCRService.extract_text(content, detected_mime)
    except Exception as e:
        if isinstance(e, HTTPException):
            raise
        raise HTTPException(status_code=400, detail=str(e))
        
    return await process_document_logic(
        db=db,
        user=user,
        doc_title=file.filename or "Uploaded Document",
        raw_text=raw_text,
        source=DocumentSource.upload,
        original_filename=file.filename
    )


@router.post("/text")
async def manual_text_document(
    request: DocumentTextRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await process_document_logic(
        db=db,
        user=user,
        doc_title=request.title,
        raw_text=request.raw_text,
        source=DocumentSource.manual,
    )


@router.post("/whatsapp")
async def upload_whatsapp_chat(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    filename = file.filename or ""
    if not filename.lower().endswith(".txt"):
        raise HTTPException(status_code=400, detail="WhatsApp upload requires a .txt export file")

    content = await file.read()
    try:
        file_text = content.decode("utf-8")
    except UnicodeDecodeError:
        file_text = content.decode("utf-8", errors="ignore")

    messages = WhatsAppService.parse_whatsapp_export(file_text)
    if not messages:
        raise HTTPException(status_code=400, detail="Invalid WhatsApp export format")

    contact_name = WhatsAppService.most_frequent_contact(messages)
    combined_text = WhatsAppService.build_combined_text(messages)

    result = await process_document_logic(
        db=db,
        user=user,
        doc_title=f"WhatsApp: {contact_name}",
        raw_text=combined_text,
        source=DocumentSource.whatsapp,
        original_filename=filename,
    )
    result["messages_parsed"] = len(messages)
    return result


@router.get("/", response_model=dict[str, list[DocumentResponse]])
async def list_documents(
    page: int = 1,
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user)
):
    try:
        offset = (page - 1) * limit
        result = await db.execute(select(Document).where(Document.user_id == user.id).offset(offset).limit(limit))
        items = result.scalars().all()
        return {"items": list(items)}
    except Exception as e:
        logger.error(f"Error fetching documents: {e}")
        raise HTTPException(status_code=500, detail="Internal Server Error")

@router.get("/{document_id}")
async def get_document(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(
        select(Document)
        .options(selectinload(Document.extracted_items))
        .where(Document.id == document_id, Document.user_id == user.id)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
        
    return {
        "document": doc,
        "items": doc.extracted_items,
    }


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(select(Document).where(Document.id == document_id, Document.user_id == user.id))
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
        
    await db.delete(doc)
    await db.commit()
