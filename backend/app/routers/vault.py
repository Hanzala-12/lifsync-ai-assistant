import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.database import get_db
from app.models.user import User
from app.services.auth_service import AuthService

# Vaulted document text is encrypted with a server-held key (see app/core/vault.py).
# This is not zero-knowledge: whoever runs the server can decrypt it.

router = APIRouter()


class VaultSetupRequest(BaseModel):
    pin: str


class VaultUnlockRequest(BaseModel):
    pin: str


class VaultResponse(BaseModel):
    success: bool
    vault_token: str | None = None
    has_vault: bool = False


@router.get("/status", response_model=VaultResponse)
async def get_vault_status(user: User = Depends(AuthService.get_current_user)):
    return VaultResponse(success=True, has_vault=bool(user.vault_password_hash))


@router.post("/setup", response_model=VaultResponse)
async def setup_vault(
    body: VaultSetupRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    if user.vault_password_hash:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Vault already set up")

    if not body.pin or len(body.pin) < 4:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="PIN must be at least 4 chars")

    user.vault_password_hash = AuthService.get_password_hash(body.pin)
    await db.commit()
    
    # Generate vault token immediately after setup
    token = AuthService.create_access_token(data={"sub": user.email, "type": "vault"})
    return VaultResponse(success=True, vault_token=token, has_vault=True)


@router.post("/unlock", response_model=VaultResponse)
@limiter.limit("5/minute")
async def unlock_vault(
    request: Request,
    body: VaultUnlockRequest,
    user: User = Depends(AuthService.get_current_user),
):
    if not user.vault_password_hash:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Vault not set up")

    if not AuthService.verify_password(body.pin, user.vault_password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid vault PIN")

    token = AuthService.create_access_token(data={"sub": user.email, "type": "vault"})
    return VaultResponse(success=True, vault_token=token, has_vault=True)

