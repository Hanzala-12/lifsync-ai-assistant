from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import AuthService
from app.services.demo_service import clear_demo_data, get_demo_status, seed_demo_data

router = APIRouter()


@router.get("/status")
async def demo_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_demo_status(db, user.id)


@router.post("/seed")
async def demo_seed(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await seed_demo_data(db, user.id)


@router.delete("/clear")
async def demo_clear(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    counts = await clear_demo_data(db, user.id)
    status = await get_demo_status(db, user.id)
    return {
        "active": status.get("active", False),
        "counts": status.get("counts", {}),
        "deleted": counts,
    }
