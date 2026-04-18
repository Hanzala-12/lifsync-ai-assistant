import asyncio
import hashlib
import json
import logging
from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import suppress
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import cast
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status, Header
from fastapi.responses import StreamingResponse

try:
    import magic
except Exception:  # pragma: no cover - runtime fallback
    magic = None
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.database import get_db
from app.models.document import Document, DocumentSource
from app.models.extracted_item import ExtractedItem, ItemType, UrgencyLevel
from app.models.reminder import Reminder, ReminderChannel
from app.models.user import User
from app.schemas.document import DocumentResponse, DocumentTextRequest
from app.schemas.item import ItemResponse
from app.services.ai_service import AIService
from app.services.auth_service import AuthService
from app.services.nlp_service import NLPService
from app.services.ocr_service import OCRService
from app.services.sender_classification_service import classify_email_by_sender
from app.services.document_service import DocumentService
from app.services.user_ai_context_service import update_user_context_from_items
from app.services.whatsapp_service import WhatsAppService

logger = logging.getLogger(__name__)
router = APIRouter()

ALLOWED_UPLOAD_MIME_TYPES = {"application/pdf", "image/png", "image/jpeg", "image/tiff"}
MAX_UPLOAD_SIZE_BYTES = 10_485_760
STREAMING_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}
PAKISTAN_TZ = ZoneInfo("Asia/Karachi")
ProgressEmitter = Callable[[str, dict[str, object] | None], Awaitable[None]]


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


def _serialize_sse_event(event_name: str, payload: dict[str, object] | None = None) -> str:
    body = payload or {}
    return f"event: {event_name}\ndata: {json.dumps(body, default=str)}\n\n"


async def _stream_document_processing(
    processor: Callable[[ProgressEmitter], Awaitable[dict]],
) -> AsyncGenerator[str, None]:
    queue: asyncio.Queue[tuple[str, dict[str, object] | None]] = asyncio.Queue()

    async def emit(event_name: str, payload: dict[str, object] | None = None) -> None:
        await queue.put((event_name, payload or {}))

    async def runner() -> None:
        try:
            result = await processor(emit)
            await queue.put(("result", result))
        except HTTPException as exc:
            await queue.put(
                (
                    "error",
                    {
                        "status": exc.status_code,
                        "detail": exc.detail,
                    },
                )
            )
        except Exception as exc:
            await queue.put(("error", {"status": 500, "detail": str(exc)}))
        finally:
            await queue.put(("done", {"ok": True}))

    task = asyncio.create_task(runner())
    try:
        while True:
            event_name, payload = await queue.get()
            yield _serialize_sse_event(event_name, payload)
            if event_name == "done":
                break
    finally:
        if not task.done():
            task.cancel()
        with suppress(Exception):
            await task

def parse_due_date(due_date_str: str | None) -> date | None:
    if not due_date_str:
        return None
    try:
        return datetime.strptime(due_date_str, "%Y-%m-%d").date()
    except ValueError:
        return None


def _build_error_detail(
    *,
    code: str,
    message: str,
    action: str,
    action_url: str,
    recoverable: bool,
    extra: dict[str, object] | None = None,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "code": code,
        "message": message,
        "action": action,
        "action_url": action_url,
        "recoverable": recoverable,
    }
    if extra:
        payload.update(extra)
    return payload


def _raise_structured_error(
    *,
    status_code: int,
    code: str,
    message: str,
    action: str,
    action_url: str = "/upload",
    recoverable: bool = True,
    extra: dict[str, object] | None = None,
) -> None:
    raise HTTPException(
        status_code=status_code,
        detail=_build_error_detail(
            code=code,
            message=message,
            action=action,
            action_url=action_url,
            recoverable=recoverable,
            extra=extra,
        ),
    )


def _map_processing_exception(exc: Exception) -> tuple[int, dict[str, object]]:
    if isinstance(exc, HTTPException) and isinstance(exc.detail, dict) and "code" in exc.detail:
        return exc.status_code, cast("dict[str, object]", exc.detail)

    detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
    message = str(detail)

    lowered = message.lower()
    if "ai service" in lowered or "provider" in lowered:
        return (
            503,
            _build_error_detail(
                code="ai_provider_unavailable",
                message="AI provider is temporarily unavailable.",
                action="Retry",
                action_url="/upload",
                recoverable=True,
            ),
        )

    return (
        500,
        _build_error_detail(
            code="extraction_failed",
            message="We could not finish extracting this document.",
            action="Retry",
            action_url="/upload",
            recoverable=True,
        ),
    )

async def process_document_logic(
    db: AsyncSession,
    user: User,
    doc_title: str,
    raw_text: str,
    source: DocumentSource,
    original_filename: str | None = None,
    file_hash: str | None = None,
    sender_email: str | None = None,
    page_count: int | None = None,
    ocr_confidence: float | None = None,
    ocr_quality: str | None = None,
    progress_callback: ProgressEmitter | None = None,
    force_review: bool = False,
    is_vaulted: bool = False,
) -> dict:
    new_doc = Document(
        user_id=user.id,
        title=doc_title,
        raw_text=raw_text,
        source=source,
        original_filename=original_filename,
        file_hash=file_hash,
        ai_processed=False,
        extraction_status="pending",
        page_count=page_count,
        token_estimate=AIService.estimate_tokens(raw_text),
        ocr_confidence=ocr_confidence,
        ocr_quality=ocr_quality,
        is_vaulted=is_vaulted,
    )
    db.add(new_doc)
    await db.commit()
    await db.refresh(new_doc)

    new_doc.extraction_status = "processing"
    await db.commit()

    hints = NLPService.extract_hints(raw_text)
    sender_document_type = None
    if sender_email and source in {DocumentSource.email, DocumentSource.gmail, DocumentSource.outlook}:
        sender_document_type = await classify_email_by_sender(db, user.id, sender_email)

    if progress_callback is not None:
        await progress_callback(
            "progress",
            {
                "document_id": str(new_doc.id),
                "stage": "classify",
                "message": "Classifying document type...",
            },
        )

    document_type = sender_document_type or AIService.classify_document(raw_text, hints)
    new_doc.document_type = document_type
    await db.commit()

    if progress_callback is not None:
        await progress_callback(
            "progress",
            {
                "stage": "ai_analysis",
                "message": "Running AI analysis...",
                "document_type": document_type,
            },
        )

    try:
        extraction_result = await AIService.extract_long_document(
            raw_text,
            hints,
            user_id=user.id,
            endpoint=f"documents.{source.value}",
            document_id=new_doc.id,
            document_type=document_type,
            source=source,
            db=db,
        )
        items = cast("list[dict]", extraction_result.get("items", []))
        new_doc.token_estimate = int(extraction_result.get("token_estimate") or new_doc.token_estimate or 0)
        new_doc.chunk_count = int(extraction_result.get("chunk_count") or 1)

        if progress_callback is not None:
            await progress_callback(
                "progress",
                {
                    "stage": "ai_analysis",
                    "message": "AI analysis complete.",
                    "chunk_count": new_doc.chunk_count,
                    "token_estimate": new_doc.token_estimate,
                    "page_count": new_doc.page_count,
                },
            )
    except Exception as exc:
        status_code, structured_detail = _map_processing_exception(exc)
        new_doc.ai_processed = False
        new_doc.extraction_status = "failed"
        new_doc.extraction_error = str(structured_detail.get("message") or "Document extraction failed")[:1000]
        await db.commit()
        raise HTTPException(status_code=status_code, detail=structured_detail) from exc

    requires_confirmation_count = 0
    try:
        for item in items:
            is_grounded, grounding_reason = AIService.verify_extraction_against_source(item, raw_text)

            confidence_value = item.get("confidence")
            try:
                confidence = float(confidence_value) if confidence_value is not None else 0.5
            except (TypeError, ValueError):
                confidence = 0.5

            requires_confirmation = bool(force_review)
            if force_review:
                grounding_reason = f"{grounding_reason}; pending_review" if grounding_reason else "pending_review"

            if not is_grounded:
                confidence = min(confidence, 0.4)
                requires_confirmation = True
                logger.warning("Ungrounded extraction item for document=%s title=%s reason=%s", new_doc.id, item.get("title"), grounding_reason)

            if confidence < 0.60:
                requires_confirmation = True
                grounding_reason = f"{grounding_reason}; low_confidence" if grounding_reason else "low_confidence"

            if new_doc.ocr_quality == "low":
                requires_confirmation = True
                grounding_reason = f"{grounding_reason}; low_ocr_quality" if grounding_reason else "low_ocr_quality"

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
                confidence=max(0.0, min(1.0, confidence)),
                source_text=item.get("source_text"),
                is_grounded=is_grounded,
                grounding_reason=grounding_reason,
                requires_confirmation=requires_confirmation,
                confirmed_at=None if requires_confirmation else datetime.now(timezone.utc),
            )
            db.add(new_item)
            if requires_confirmation:
                requires_confirmation_count += 1

            await db.flush()
            await AIService.flag_duplicate_item(db, new_item)
            await db.flush()

            if due_date and not requires_confirmation:
                # Reminder 2 days before due date at 9 AM PKT.
                remind_at_local = datetime(due_date.year, due_date.month, due_date.day, 9, 0, tzinfo=PAKISTAN_TZ) - timedelta(days=2)
                remind_at = remind_at_local.astimezone(timezone.utc)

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

        await update_user_context_from_items(db, user.id, items)
    except Exception as exc:
        await db.rollback()
        failed_doc = await db.get(Document, new_doc.id)
        status_code, structured_detail = _map_processing_exception(exc)
        if failed_doc is not None:
            failed_doc.ai_processed = False
            failed_doc.extraction_status = "failed"
            failed_doc.extraction_error = str(structured_detail.get("message") or "Document extraction failed")[:1000]
            await db.commit()
        raise HTTPException(status_code=status_code, detail=structured_detail) from exc

    new_doc.ai_processed = True
    new_doc.extraction_status = "success"
    new_doc.extraction_error = None

    await db.commit()
    await db.refresh(new_doc)

    items_res = await db.execute(select(ExtractedItem).where(ExtractedItem.document_id == new_doc.id, ExtractedItem.deleted_at.is_(None)))
    fetched_items = items_res.scalars().all()

    await DocumentService.attempt_utility_auto_link(
        db=db,
        document=new_doc,
        extracted_items=list(fetched_items),
        user_id=user.id
    )

    if progress_callback is not None:
        await progress_callback(
            "progress",
            {
                "stage": "review",
                "message": f"Extraction complete. {len(items)} item(s) ready for review.",
                "items_extracted": len(items),
                "requires_confirmation_count": requires_confirmation_count,
            },
        )

    return {
        "message": "Processed successfully",
        "document_id": str(new_doc.id),
        "items_extracted": len(items),
        "requires_confirmation_count": requires_confirmation_count,
        "extraction_status": new_doc.extraction_status,
        "document_type": new_doc.document_type,
        "page_count": new_doc.page_count,
        "token_estimate": new_doc.token_estimate,
        "chunk_count": new_doc.chunk_count,
        "ocr_quality": new_doc.ocr_quality,
        "ocr_confidence": new_doc.ocr_confidence,
    }


@router.post("/upload")
@limiter.limit("20/hour")
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    try:
        content = await file.read()
        upload_size = len(content)
        if upload_size > MAX_UPLOAD_SIZE_BYTES:
            _raise_structured_error(
                status_code=413,
                code="file_too_large",
                message="This file is too large. Maximum allowed size is 10MB.",
                action="Choose smaller file",
                recoverable=True,
            )

        sniff_bytes = content[:2048]
        detected_mime = _detect_upload_mime(sniff_bytes)
        if detected_mime not in ALLOWED_UPLOAD_MIME_TYPES:
            _raise_structured_error(
                status_code=415,
                code="unsupported_file_type",
                message="Unsupported file type. Please upload PDF, PNG, JPG, or TIFF.",
                action="Use supported format",
                recoverable=True,
            )

        file_hash = hashlib.sha256(content).hexdigest()
        duplicate_stmt = select(Document).where(
            Document.user_id == user.id,
            Document.file_hash == file_hash,
            Document.deleted_at.is_(None),
        )
        duplicate_result = await db.execute(duplicate_stmt)
        duplicate_doc = duplicate_result.scalar_one_or_none()
        if duplicate_doc is not None:
            _raise_structured_error(
                status_code=409,
                code="duplicate_document",
                message="This file has already been uploaded.",
                action="Open existing",
                action_url=f"/documents/{duplicate_doc.id}",
                recoverable=True,
                extra={"existing_document_id": str(duplicate_doc.id)},
            )

        ocr_result = await asyncio.to_thread(OCRService.extract_text_with_quality, content, detected_mime)
        raw_text = str(ocr_result["text"] or "")
        if not raw_text.strip():
            _raise_structured_error(
                status_code=422,
                code="ocr_empty_text",
                message="We could not read text from this file.",
                action="Upload clearer scan",
                recoverable=True,
            )
    except Exception as e:
        if isinstance(e, HTTPException):
            raise
        _raise_structured_error(
            status_code=400,
            code="extraction_failed",
            message="Upload could not be processed.",
            action="Retry",
            recoverable=True,
        )
        
    return await process_document_logic(
        db=db,
        user=user,
        doc_title=file.filename or "Uploaded Document",
        raw_text=raw_text,
        source=DocumentSource.upload,
        original_filename=file.filename,
        file_hash=file_hash,
        page_count=int(ocr_result["page_count"]) if ocr_result.get("page_count") is not None else None,
        ocr_confidence=float(ocr_result["mean_confidence"]) if ocr_result.get("mean_confidence") is not None else None,
        ocr_quality=str(ocr_result["quality_label"]) if ocr_result.get("quality_label") is not None else None,
        is_vaulted=vaulted,
    )


@router.post("/upload/stream")
@limiter.limit("20/hour")
async def upload_document_stream(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    filename = file.filename or "Uploaded Document"
    try:
        upload_content = await file.read()
    except Exception as exc:
        logger.exception("Failed to read streamed upload bytes", exc_info=exc)
        _raise_structured_error(
            status_code=400,
            code="extraction_failed",
            message="Upload could not be processed.",
            action="Retry",
            recoverable=True,
        )

    async def _processor(emit: ProgressEmitter) -> dict:
        await emit(
            "progress",
            {
                "stage": "upload",
                "message": "Upload received. Validating file...",
            },
        )

        try:
            content = upload_content
            upload_size = len(content)
            if upload_size > MAX_UPLOAD_SIZE_BYTES:
                _raise_structured_error(
                    status_code=413,
                    code="file_too_large",
                    message="This file is too large. Maximum allowed size is 10MB.",
                    action="Choose smaller file",
                    recoverable=True,
                )

            sniff_bytes = content[:2048]
            detected_mime = _detect_upload_mime(sniff_bytes)
            if detected_mime not in ALLOWED_UPLOAD_MIME_TYPES:
                _raise_structured_error(
                    status_code=415,
                    code="unsupported_file_type",
                    message="Unsupported file type. Please upload PDF, PNG, JPG, or TIFF.",
                    action="Use supported format",
                    recoverable=True,
                )

            file_hash = hashlib.sha256(content).hexdigest()
            duplicate_stmt = select(Document).where(
                Document.user_id == user.id,
                Document.file_hash == file_hash,
                Document.deleted_at.is_(None),
            )
            duplicate_result = await db.execute(duplicate_stmt)
            duplicate_doc = duplicate_result.scalar_one_or_none()
            if duplicate_doc is not None:
                _raise_structured_error(
                    status_code=409,
                    code="duplicate_document",
                    message="This file has already been uploaded.",
                    action="Open existing",
                    action_url=f"/documents/{duplicate_doc.id}",
                    recoverable=True,
                    extra={"existing_document_id": str(duplicate_doc.id)},
                )

            await emit(
                "progress",
                {
                    "stage": "ocr",
                    "message": "Running OCR and quality analysis...",
                },
            )

            ocr_result = await asyncio.to_thread(OCRService.extract_text_with_quality, content, detected_mime)
            raw_text = str(ocr_result.get("text") or "")
            if not raw_text.strip():
                _raise_structured_error(
                    status_code=422,
                    code="ocr_empty_text",
                    message="We could not read text from this file.",
                    action="Upload clearer scan",
                    recoverable=True,
                )

            quality_label = str(ocr_result.get("quality_label") or "unknown")
            mean_conf = ocr_result.get("mean_confidence")
            await emit(
                "progress",
                {
                    "stage": "ocr",
                    "message": f"OCR complete (quality: {quality_label}).",
                    "ocr_quality": quality_label,
                    "ocr_confidence": float(mean_conf) if mean_conf is not None else None,
                },
            )
        except Exception as exc:
            if isinstance(exc, HTTPException):
                raise
            logger.exception("Stream upload preprocessing failed", exc_info=exc)
            _raise_structured_error(
                status_code=400,
                code="extraction_failed",
                message="Upload could not be processed.",
                action="Retry",
                recoverable=True,
            )

        return await process_document_logic(
            db=db,
            user=user,
            doc_title=filename,
            raw_text=raw_text,
            source=DocumentSource.upload,
            original_filename=filename,
            file_hash=file_hash,
            page_count=int(ocr_result["page_count"]) if ocr_result.get("page_count") is not None else None,
            ocr_confidence=float(ocr_result["mean_confidence"]) if ocr_result.get("mean_confidence") is not None else None,
            ocr_quality=str(ocr_result["quality_label"]) if ocr_result.get("quality_label") is not None else None,
            progress_callback=emit,
            force_review=True,
            is_vaulted=vaulted,
        )

    return StreamingResponse(
        _stream_document_processing(_processor),
        media_type="text/event-stream",
        headers=STREAMING_HEADERS,
    )


@router.post("/text")
@limiter.limit("40/hour")
async def manual_text_document(
    request: Request,
    payload: DocumentTextRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    if not payload.raw_text.strip():
        _raise_structured_error(
            status_code=422,
            code="extraction_failed",
            message="Please paste some text before processing.",
            action="Paste text",
            recoverable=True,
        )

    return await process_document_logic(
        db=db,
        user=user,
        doc_title=payload.title,
        raw_text=payload.raw_text,
        source=DocumentSource.manual,
        is_vaulted=vaulted,
    )


@router.post("/text/stream")
@limiter.limit("40/hour")
async def manual_text_document_stream(
    request: Request,
    payload: DocumentTextRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    if not payload.raw_text.strip():
        _raise_structured_error(
            status_code=422,
            code="extraction_failed",
            message="Please paste some text before processing.",
            action="Paste text",
            recoverable=True,
        )

    async def _processor(emit: ProgressEmitter) -> dict:
        await emit(
            "progress",
            {
                "stage": "upload",
                "message": "Text received.",
            },
        )
        await emit(
            "progress",
            {
                "stage": "ocr",
                "message": "OCR skipped for plain text input.",
                "ocr_quality": "n/a",
            },
        )
        return await process_document_logic(
            db=db,
            user=user,
            doc_title=payload.title,
            raw_text=payload.raw_text,
            source=DocumentSource.manual,
            progress_callback=emit,
            force_review=True,
            is_vaulted=vaulted,
        )

    return StreamingResponse(
        _stream_document_processing(_processor),
        media_type="text/event-stream",
        headers=STREAMING_HEADERS,
    )


@router.post("/whatsapp")
@limiter.limit("20/hour")
async def upload_whatsapp_chat(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    filename = file.filename or ""
    if not filename.lower().endswith(".txt"):
        _raise_structured_error(
            status_code=400,
            code="invalid_whatsapp_export",
            message="WhatsApp upload requires a .txt export file.",
            action="Use .txt export",
            recoverable=True,
        )

    content = await file.read()
    file_hash = hashlib.sha256(content).hexdigest()
    duplicate_stmt = select(Document).where(
        Document.user_id == user.id,
        Document.file_hash == file_hash,
        Document.deleted_at.is_(None),
    )
    duplicate_result = await db.execute(duplicate_stmt)
    duplicate_doc = duplicate_result.scalar_one_or_none()
    if duplicate_doc is not None:
        _raise_structured_error(
            status_code=409,
            code="duplicate_document",
            message="This file has already been uploaded.",
            action="Open existing",
            action_url=f"/documents/{duplicate_doc.id}",
            recoverable=True,
            extra={"existing_document_id": str(duplicate_doc.id)},
        )

    try:
        file_text = content.decode("utf-8")
    except UnicodeDecodeError:
        file_text = content.decode("utf-8", errors="ignore")

    messages = WhatsAppService.parse_whatsapp_export(file_text)
    if not messages:
        _raise_structured_error(
            status_code=400,
            code="invalid_whatsapp_export",
            message="Invalid WhatsApp export format.",
            action="Re-export chat",
            recoverable=True,
        )

    contact_name = WhatsAppService.most_frequent_contact(messages)
    combined_text = WhatsAppService.build_combined_text(messages)

    result = await process_document_logic(
        db=db,
        user=user,
        doc_title=f"WhatsApp: {contact_name}",
        raw_text=combined_text,
        source=DocumentSource.whatsapp,
        original_filename=filename,
        file_hash=file_hash,
        is_vaulted=vaulted,
    )
    result["messages_parsed"] = len(messages)
    return result


@router.post("/whatsapp/stream")
@limiter.limit("20/hour")
async def upload_whatsapp_chat_stream(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
    vaulted: bool = Query(False),
    x_vault_token: str | None = Header(default=None),
):
    if vaulted:
        if not x_vault_token:
            raise HTTPException(status_code=403, detail="Vault access required")
        try:
            payload_vault = AuthService.decode_access_token(x_vault_token)
            if payload_vault.get("sub") != user.email or payload_vault.get("type") != "vault":
                raise HTTPException(status_code=403, detail="Invalid vault token")
        except Exception:
            raise HTTPException(status_code=403, detail="Invalid vault token")
    filename = file.filename or ""
    try:
        upload_content = await file.read()
    except Exception as exc:
        logger.exception("Failed to read streamed WhatsApp upload bytes", exc_info=exc)
        _raise_structured_error(
            status_code=400,
            code="invalid_whatsapp_export",
            message="Upload could not be processed.",
            action="Retry",
            recoverable=True,
        )

    async def _processor(emit: ProgressEmitter) -> dict:
        await emit(
            "progress",
            {
                "stage": "upload",
                "message": "Upload received. Parsing WhatsApp export...",
            },
        )

        if not filename.lower().endswith(".txt"):
            _raise_structured_error(
                status_code=400,
                code="invalid_whatsapp_export",
                message="WhatsApp upload requires a .txt export file.",
                action="Use .txt export",
                recoverable=True,
            )

        content = upload_content
        file_hash = hashlib.sha256(content).hexdigest()
        duplicate_stmt = select(Document).where(
            Document.user_id == user.id,
            Document.file_hash == file_hash,
            Document.deleted_at.is_(None),
        )
        duplicate_result = await db.execute(duplicate_stmt)
        duplicate_doc = duplicate_result.scalar_one_or_none()
        if duplicate_doc is not None:
            _raise_structured_error(
                status_code=409,
                code="duplicate_document",
                message="This file has already been uploaded.",
                action="Open existing",
                action_url=f"/documents/{duplicate_doc.id}",
                recoverable=True,
                extra={"existing_document_id": str(duplicate_doc.id)},
            )

        try:
            file_text = content.decode("utf-8")
        except UnicodeDecodeError:
            file_text = content.decode("utf-8", errors="ignore")

        messages = WhatsAppService.parse_whatsapp_export(file_text)
        if not messages:
            _raise_structured_error(
                status_code=400,
                code="invalid_whatsapp_export",
                message="Invalid WhatsApp export format.",
                action="Re-export chat",
                recoverable=True,
            )

        await emit(
            "progress",
            {
                "stage": "ocr",
                "message": "OCR skipped for chat export.",
                "ocr_quality": "n/a",
            },
        )

        contact_name = WhatsAppService.most_frequent_contact(messages)
        combined_text = WhatsAppService.build_combined_text(messages)

        result = await process_document_logic(
            db=db,
            user=user,
            doc_title=f"WhatsApp: {contact_name}",
            raw_text=combined_text,
            source=DocumentSource.whatsapp,
            original_filename=filename,
            file_hash=file_hash,
            progress_callback=emit,
            force_review=True,
            is_vaulted=vaulted,
        )
        result["messages_parsed"] = len(messages)
        return result

    return StreamingResponse(
        _stream_document_processing(_processor),
        media_type="text/event-stream",
        headers=STREAMING_HEADERS,
    )


@router.get("/", response_model=dict[str, object])
async def list_documents(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user)
):
    try:
        offset = (page - 1) * limit
        result = await db.execute(
            select(Document)
            .where(Document.user_id == user.id, Document.deleted_at.is_(None))
            .order_by(Document.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items = result.scalars().all()
        return {
            "items": [DocumentResponse.model_validate(d).model_dump(mode="json") for d in items],
            "page": page,
            "limit": limit,
            "last_synced_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        logger.error(f"Error fetching documents: {e}")
        raise HTTPException(status_code=500, detail="Internal Server Error")

@router.get("/{document_id}/status")
async def get_document_status(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(
        select(Document)
        .where(Document.id == document_id, Document.user_id == user.id, Document.deleted_at.is_(None))
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    
    # Just return whatever progress state can be sent back
    return {"status": doc.extraction_status, "document_id": str(doc.id)}

@router.get("/{document_id}")
async def get_document(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(
        select(Document)
        .where(Document.id == document_id, Document.user_id == user.id, Document.deleted_at.is_(None))
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    items_result = await db.execute(
        select(ExtractedItem)
        .where(
            ExtractedItem.document_id == doc.id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
        .order_by(ExtractedItem.confidence.asc().nulls_first(), ExtractedItem.created_at.asc())
    )
    active_items = items_result.scalars().all()

    return {
        "document": DocumentResponse.model_validate(doc).model_dump(mode="json"),
        "items": [ItemResponse.model_validate(i).model_dump(mode="json") for i in active_items],
    }


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == user.id,
            Document.deleted_at.is_(None),
        )
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    now = datetime.now(timezone.utc)
    doc.deleted_at = now

    items_result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.document_id == doc.id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    for item in items_result.scalars().all():
        item.deleted_at = now

    await db.commit()


@router.patch("/{document_id}/restore", response_model=DocumentResponse)
async def restore_document(document_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(AuthService.get_current_user)):
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == user.id,
            Document.deleted_at.is_not(None),
        )
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    doc.deleted_at = None

    items_result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.document_id == doc.id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_not(None),
        )
    )
    for item in items_result.scalars().all():
        item.deleted_at = None

    await db.commit()
    await db.refresh(doc)
    return doc
