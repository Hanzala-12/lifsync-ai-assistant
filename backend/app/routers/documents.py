from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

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

logger = logging.getLogger(__name__)
router = APIRouter()

def compute_urgency(due_date_str: str | None) -> UrgencyLevel:
    if not due_date_str:
        return UrgencyLevel.low
    try:
        due = datetime.strptime(due_date_str, "%Y-%m-%d").date()
        today = datetime.now(timezone.utc).date()
        diff = (due - today).days

        if diff < 0:
            return UrgencyLevel.overdue
        elif diff <= 3:
            return UrgencyLevel.high
        elif diff <= 7:
            return UrgencyLevel.medium
        else:
            return UrgencyLevel.low
    except ValueError:
        return UrgencyLevel.low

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
    items = await AIService.extract_actionable_items(raw_text, hints)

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
        urgency = compute_urgency(item.get("due_date"))

        amount_val = item.get("amount")
        if amount_val is not None:
             amount_val = Decimal(str(amount_val))

        new_item = ExtractedItem(
            document_id=new_doc.id,
            user_id=user.id,
            item_type=ItemType(item.get("item_type", "other")),
            title=item.get("title", "Untitled Item"),
            description=item.get("description"),
            due_date=item.get("due_date"),
            amount=amount_val,
            currency=item.get("currency", "PKR"),
            entity_name=item.get("entity_name"),
            urgency=urgency,
        )
        db.add(new_item)
        await db.flush()

        if item.get("due_date"):
            due = datetime.strptime(item.get("due_date"), "%Y-%m-%d").date()
            # Reminder 2 days before due date at 9 AM UTC
            remind_at = datetime(due.year, due.month, due.day, 9, 0, tzinfo=timezone.utc) - timedelta(days=2)
            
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
        content = await file.read()
        raw_text = OCRService.extract_text(content, file.content_type)
    except Exception as e:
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
