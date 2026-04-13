import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.user import User
from app.schemas.item import (
    BulkActionResponse,
    BulkDueDateRequest,
    BulkItemsRequest,
    ItemResponse,
    ItemUpdateRequest,
)
from app.services.auth_service import AuthService
from app.services.correction_service import record_extraction_corrections
from app.services.fuel_service import get_fuel_summary
from app.services.medication_service import get_medication_summary

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/", response_model=dict[str, object])
async def list_items(
    item_type: str | None = Query(None, alias="type"),
    urgency: str | None = None,
    resolved: bool | None = None,
    requires_confirmation: bool | None = None,
    include_duplicates: bool = Query(False),
    only_duplicates: bool = Query(False),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    filters = [ExtractedItem.user_id == user.id, ExtractedItem.deleted_at.is_(None)]
    
    if item_type:
        filters.append(ExtractedItem.item_type == item_type)
    if urgency:
        filters.append(ExtractedItem.final_urgency == urgency)
    if resolved is not None:
        filters.append(ExtractedItem.is_resolved == resolved)
    if requires_confirmation is not None:
        filters.append(ExtractedItem.requires_confirmation == requires_confirmation)
    if only_duplicates:
        filters.append(ExtractedItem.is_duplicate.is_(True))
    elif not include_duplicates:
        filters.append(ExtractedItem.is_duplicate.is_(False))

    offset = (page - 1) * limit
    stmt = (
        select(ExtractedItem)
        .where(*filters)
        .order_by(ExtractedItem.due_date.asc().nulls_last())
        .offset(offset)
        .limit(limit)
    )
    total_stmt = select(func.count()).select_from(ExtractedItem).where(*filters)
        
    result = await db.execute(stmt)
    total_result = await db.execute(total_stmt)
    items = result.scalars().all()
    total = int(total_result.scalar_one() or 0)
    return {
        "items": list(items),
        "page": page,
        "limit": limit,
        "total": total,
        "last_synced_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/summary")
async def get_items_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(select(ExtractedItem).where(ExtractedItem.user_id == user.id, ExtractedItem.deleted_at.is_(None)))
    items = result.scalars().all()
    
    summary = {
        "total": len(items),
        "overdue": sum(1 for i in items if i.final_urgency == "overdue" and not i.is_resolved and not i.requires_confirmation),
        "high_urgency": sum(1 for i in items if i.final_urgency == "high" and not i.is_resolved and not i.requires_confirmation),
        "resolved": sum(1 for i in items if i.is_resolved),
        "duplicates_detected": sum(1 for i in items if i.is_duplicate and not i.is_resolved),
        "by_category": {}
    }
    
    for i in items:
        if not i.is_resolved and not i.requires_confirmation:
            t = i.item_type.value
            summary["by_category"][t] = summary["by_category"].get(t, 0) + 1

    fuel_summary = await get_fuel_summary(db=db, user_id=user.id)
    medication_summary = await get_medication_summary(db=db, user_id=user.id)

    summary["fuel"] = {
        "total_spend_this_month": fuel_summary.total_spend_this_month,
        "anomaly_detected": fuel_summary.anomaly_detected,
        "anomaly_message": fuel_summary.anomaly_message,
    }
    summary["medications"] = {
        "active_count": medication_summary.active_medications_count,
        "due_for_refill_count": medication_summary.due_for_refill_count,
        "overdue_count": medication_summary.overdue_count,
        "spend_this_month_pkr": medication_summary.spend_this_month_pkr,
    }
            
    return summary


@router.patch("/{item_id}", response_model=ItemResponse)
async def update_item(
    item_id: UUID,
    request: ItemUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.id == item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    update_data = request.model_dump(exclude_unset=True)

    if "duplicate_of" in update_data and update_data["duplicate_of"] == item.id:
        raise HTTPException(status_code=400, detail="An item cannot reference itself as original")

    if "duplicate_of" in update_data and update_data["duplicate_of"] is not None:
        original_result = await db.execute(
            select(ExtractedItem).where(
                ExtractedItem.id == update_data["duplicate_of"],
                ExtractedItem.user_id == user.id,
                ExtractedItem.deleted_at.is_(None),
            )
        )
        if original_result.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="Original item not found")
        update_data["is_duplicate"] = True

    if "duplicate_of" in update_data and update_data["duplicate_of"] is None:
        update_data["is_duplicate"] = False

    if "is_duplicate" in update_data and update_data["is_duplicate"] is False and "duplicate_of" not in update_data:
        update_data["duplicate_of"] = None
    
    if "is_resolved" in update_data and update_data["is_resolved"] and not item.is_resolved:
        if item.requires_confirmation:
            raise HTTPException(status_code=409, detail="Item requires manual confirmation before completion")
        item.resolved_at = datetime.now(timezone.utc)
        item.completed_at = item.resolved_at
    if "is_resolved" in update_data and not update_data["is_resolved"] and item.is_resolved:
        item.resolved_at = None
        item.completed_at = None

    await record_extraction_corrections(db=db, user_id=user.id, item=item, update_data=update_data)
        
    for key, value in update_data.items():
        setattr(item, key, value)
        
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/{item_id}/confirm", response_model=ItemResponse)
async def confirm_item(
    item_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.id == item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    item.requires_confirmation = False
    item.confirmed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/bulk/confirm", response_model=BulkActionResponse)
async def bulk_confirm_items(
    request: BulkItemsRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    requested_ids = list(dict.fromkeys(request.item_ids))
    stmt = select(ExtractedItem).where(
        ExtractedItem.id.in_(requested_ids),
        ExtractedItem.user_id == user.id,
        ExtractedItem.deleted_at.is_(None),
        ExtractedItem.requires_confirmation.is_(True),
    )
    result = await db.execute(stmt)
    items = result.scalars().all()
    if len(items) != len(requested_ids):
        raise HTTPException(status_code=404, detail="One or more items were not found in review state")

    now = datetime.now(timezone.utc)
    for item in items:
        item.requires_confirmation = False
        item.confirmed_at = now

    await db.commit()
    return {"updated": len(items), "item_ids": requested_ids}


@router.patch("/bulk/reject", response_model=BulkActionResponse)
async def bulk_reject_items(
    request: BulkItemsRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    requested_ids = list(dict.fromkeys(request.item_ids))
    stmt = select(ExtractedItem).where(
        ExtractedItem.id.in_(requested_ids),
        ExtractedItem.user_id == user.id,
        ExtractedItem.deleted_at.is_(None),
        ExtractedItem.requires_confirmation.is_(True),
    )
    result = await db.execute(stmt)
    items = result.scalars().all()
    if len(items) != len(requested_ids):
        raise HTTPException(status_code=404, detail="One or more items were not found in review state")

    now = datetime.now(timezone.utc)
    for item in items:
        item.deleted_at = now

    await db.commit()
    return {"updated": len(items), "item_ids": requested_ids}


@router.patch("/bulk/due-date", response_model=BulkActionResponse)
async def bulk_update_due_date(
    request: BulkDueDateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    requested_ids = list(dict.fromkeys(request.item_ids))
    stmt = select(ExtractedItem).where(
        ExtractedItem.id.in_(requested_ids),
        ExtractedItem.user_id == user.id,
        ExtractedItem.deleted_at.is_(None),
        ExtractedItem.requires_confirmation.is_(True),
    )
    result = await db.execute(stmt)
    items = result.scalars().all()
    if len(items) != len(requested_ids):
        raise HTTPException(status_code=404, detail="One or more items were not found in review state")

    for item in items:
        item.due_date = request.due_date

    await db.commit()
    return {"updated": len(items), "item_ids": requested_ids}


@router.patch("/{item_id}/mark-done", response_model=ItemResponse)
async def mark_item_done(
    item_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.id == item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    if item.requires_confirmation:
        raise HTTPException(status_code=409, detail="Item requires manual confirmation before completion")

    if not item.is_resolved:
        now = datetime.now(timezone.utc)
        item.is_resolved = True
        item.resolved_at = now
        item.completed_at = now
        await db.commit()
        await db.refresh(item)

    return item


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(
    item_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.id == item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    item.deleted_at = datetime.now(timezone.utc)
    await db.commit()


@router.patch("/{item_id}/restore", response_model=ItemResponse)
async def restore_item(
    item_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(
        select(ExtractedItem).where(
            ExtractedItem.id == item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_not(None),
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    item.deleted_at = None
    await db.commit()
    await db.refresh(item)
    return item
