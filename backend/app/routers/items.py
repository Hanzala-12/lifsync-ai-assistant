import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.user import User
from app.schemas.item import ItemResponse, ItemUpdateRequest
from app.services.auth_service import AuthService
from app.services.fuel_service import get_fuel_summary
from app.services.medication_service import get_medication_summary

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/", response_model=dict[str, list[ItemResponse]])
async def list_items(
    item_type: str | None = Query(None, alias="type"),
    urgency: str | None = None,
    resolved: bool | None = None,
    include_duplicates: bool = Query(False),
    only_duplicates: bool = Query(False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(ExtractedItem).where(ExtractedItem.user_id == user.id)
    
    if item_type:
        stmt = stmt.where(ExtractedItem.item_type == item_type)
    if urgency:
        stmt = stmt.where(ExtractedItem.final_urgency == urgency)
    if resolved is not None:
        stmt = stmt.where(ExtractedItem.is_resolved == resolved)
    if only_duplicates:
        stmt = stmt.where(ExtractedItem.is_duplicate.is_(True))
    elif not include_duplicates:
        stmt = stmt.where(ExtractedItem.is_duplicate.is_(False))
        
    stmt = stmt.order_by(ExtractedItem.due_date.asc().nulls_last())
    result = await db.execute(stmt)
    items = result.scalars().all()
    return {"items": list(items)}


@router.get("/summary")
async def get_items_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(select(ExtractedItem).where(ExtractedItem.user_id == user.id))
    items = result.scalars().all()
    
    summary = {
        "total": len(items),
        "overdue": sum(1 for i in items if i.final_urgency == "overdue" and not i.is_resolved),
        "high_urgency": sum(1 for i in items if i.final_urgency == "high" and not i.is_resolved),
        "resolved": sum(1 for i in items if i.is_resolved),
        "duplicates_detected": sum(1 for i in items if i.is_duplicate and not i.is_resolved),
        "by_category": {}
    }
    
    for i in items:
        if not i.is_resolved:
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
    result = await db.execute(select(ExtractedItem).where(ExtractedItem.id == item_id, ExtractedItem.user_id == user.id))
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
        item.resolved_at = datetime.now(timezone.utc)
        
    for key, value in update_data.items():
        setattr(item, key, value)
        
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(
    item_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    result = await db.execute(select(ExtractedItem).where(ExtractedItem.id == item_id, ExtractedItem.user_id == user.id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
        
    await db.delete(item)
    await db.commit()
