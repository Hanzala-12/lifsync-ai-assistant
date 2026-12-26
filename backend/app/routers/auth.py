import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.database import get_db
from app.models.token_blocklist import TokenBlocklist
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, UserResponse
from app.services.audit_service import enqueue_audit_event
from app.services.auth_service import ACCESS_TOKEN_EXPIRE_MINUTES, AuthService, get_request_token

logger = logging.getLogger(__name__)
router = APIRouter()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=UserResponse)
@limiter.limit("5/minute")
async def register_user(request: Request, body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    normalized_email = str(body.email).strip().lower()

    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    new_user = User(
        email=normalized_email,
        hashed_password=AuthService.get_password_hash(body.password),
        full_name=body.full_name,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    
    return new_user


@router.post("/login")
@limiter.limit("5/minute")
async def login_user(request: Request, body: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    normalized_email = str(body.email).strip().lower()

    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    user = result.scalar_one_or_none()
    
    if not user or not AuthService.verify_password(body.password, user.hashed_password):
        enqueue_audit_event(
            event="auth.login.failed",
            user_id=user.id if user else None,
            ip_address=(request.client.host if request.client else None),
            metadata={"status": "failed"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = AuthService.create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )

    enqueue_audit_event(
        event="auth.login.success",
        user_id=user.id,
        ip_address=(request.client.host if request.client else None),
        metadata={"status": "success"},
    )
    
    response.set_cookie(
        key="lifesync_token",
        value=access_token,
        httponly=True,
        secure=True,  # Set to False for local dev if not HTTPS
        samesite="strict",
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    return {"message": "Login successful", "access_token": access_token, "token_type": "bearer"}


@router.get("/me", response_model=UserResponse)
async def get_current_user_profile(current_user: User = Depends(AuthService.get_current_user)):
    return current_user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("5/minute")
async def logout_user(
    request: Request,
    response: Response,
    token: str | None = Depends(get_request_token),
    current_user: User = Depends(AuthService.get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        payload = AuthService.decode_access_token(token)
        jti_raw = payload.get("jti")
        exp_raw = payload.get("exp")
        if not isinstance(jti_raw, str) or exp_raw is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

        token_jti = uuid.UUID(jti_raw)
        expires_at = datetime.fromtimestamp(float(exp_raw), tz=timezone.utc)
    except (InvalidTokenError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc

    db.add(TokenBlocklist(id=token_jti, user_id=current_user.id, expires_at=expires_at))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()

    enqueue_audit_event(
        event="auth.logout",
        user_id=current_user.id,
        ip_address=(request.client.host if request.client else None),
        metadata={"status": "success"},
    )

    response.delete_cookie(key="lifesync_token", httponly=True, secure=True, samesite="strict")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
