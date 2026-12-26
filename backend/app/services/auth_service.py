import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, cast

import bcrypt
import jwt
from fastapi import Cookie, Depends, Header, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from structlog.contextvars import bind_contextvars

from app.database import get_db
from app.models.token_blocklist import TokenBlocklist
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def get_request_token(
    authorization: str | None = Header(None),
    lifesync_token: str | None = Cookie(None),
) -> str | None:
    """Bearer header first (phone app, separate web origin), cookie as fallback."""
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return lifesync_token

SECRET_KEY = os.getenv("SECRET_KEY", "your-jwt-secret-key-here")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))


def validate_auth_settings() -> None:
    if len(SECRET_KEY) < 32:
        raise ValueError("SECRET_KEY must be at least 32 characters")

class AuthService:
    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        return bool(bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8')))

    @staticmethod
    def get_password_hash(password: str) -> str:
        return str(bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8'))

    @staticmethod
    def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
        to_encode = data.copy()
        if expires_delta:
            expire = datetime.now(timezone.utc) + expires_delta
        else:
            expire = datetime.now(timezone.utc) + timedelta(minutes=15)
        to_encode.update({"exp": expire, "jti": str(uuid.uuid4())})
        return cast("str", jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM))

    @staticmethod
    def decode_access_token(token: str) -> dict[str, Any]:
        return cast("dict[str, Any]", jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM]))

    @staticmethod
    async def get_current_user(
        token: str | None = Depends(get_request_token),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="No token provided",
                headers={"WWW-Authenticate": "Bearer"},
            )
        email: str
        jti: uuid.UUID
        credentials_exception = HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
        try:
            payload = AuthService.decode_access_token(token)
            email_raw = payload.get("sub")
            jti_raw = payload.get("jti")
            if payload.get("type") == "vault":
                raise credentials_exception
            if not isinstance(email_raw, str):
                raise credentials_exception
            email = email_raw
            if not isinstance(jti_raw, str):
                raise credentials_exception
            try:
                jti = uuid.UUID(jti_raw)
            except ValueError as exc:
                raise credentials_exception from exc
        except InvalidTokenError:
            raise credentials_exception

        revoked_result = await db.execute(select(TokenBlocklist).where(TokenBlocklist.id == jti))
        if revoked_result.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token has been revoked",
                headers={"WWW-Authenticate": "Bearer"},
            )

        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if user is None:
            raise credentials_exception
        bind_contextvars(user_id=str(user.id))
        return user
