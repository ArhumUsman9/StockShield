import hashlib
import logging
import secrets
import time
from datetime import timedelta, timezone
from typing import Any, Optional
from uuid import UUID, uuid4

import bcrypt
import httpx
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.models.entities import Organization, PasswordResetToken, User
from app.utils.time import utc_now

logger = logging.getLogger("stockshield.auth")

_COGNITO_JWKS_CACHE: dict[str, Any] = {"issuer": "", "keys": None, "fetched_at": 0.0}
_JWKS_TTL_SECONDS = 3600.0


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user: User) -> str:
    settings = get_settings()
    now = utc_now()
    payload = {
        "sub": str(user.id),
        "org_id": str(user.organization_id),
        "role": user.role.value,
        "ver": int(user.token_version or 1),
        "jti": str(uuid4()),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_access_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def _fetch_cognito_jwks(
    region: str,
    user_pool_id: str,
    *,
    force_refresh: bool = False,
) -> Optional[dict[str, Any]]:
    issuer = f"https://cognito-idp.{region}.amazonaws.com/{user_pool_id}"
    age = time.monotonic() - float(_COGNITO_JWKS_CACHE.get("fetched_at", 0.0))
    if (
        not force_refresh
        and _COGNITO_JWKS_CACHE["issuer"] == issuer
        and _COGNITO_JWKS_CACHE["keys"]
        and age < _JWKS_TTL_SECONDS
    ):
        return _COGNITO_JWKS_CACHE["keys"]
    try:
        resp = httpx.get(f"{issuer}/.well-known/jwks.json", timeout=5.0)
        resp.raise_for_status()
        jwks = resp.json()
        _COGNITO_JWKS_CACHE["issuer"] = issuer
        _COGNITO_JWKS_CACHE["keys"] = jwks
        _COGNITO_JWKS_CACHE["fetched_at"] = time.monotonic()
        return jwks
    except Exception as exc:
        logger.warning("Failed to fetch Cognito JWKS: %s", exc)
        return None


def decode_and_resolve_user(db: Session, token: str) -> Optional[User]:
    settings = get_settings()

    if settings.auth_mode in ("local", "hybrid"):
        try:
            payload = jwt.decode(
                token,
                settings.jwt_secret_key,
                algorithms=[settings.jwt_algorithm],
                issuer=settings.jwt_issuer,
                audience=settings.jwt_audience,
                options={"require_exp": True, "require_iat": True, "require_sub": True},
            )
            user_id = payload.get("sub")
            token_ver = payload.get("ver")
            if user_id and token_ver is not None:
                user = db.get(User, UUID(str(user_id)))
                if user and int(user.token_version or 1) == int(token_ver):
                    return user
        except (JWTError, ValueError, TypeError):
            pass

    if settings.auth_mode in ("cognito", "hybrid") and settings.cognito_user_pool_id:
        jwks = _fetch_cognito_jwks(settings.cognito_region, settings.cognito_user_pool_id)
        if jwks:
            try:
                header = jwt.get_unverified_header(token)
                kid = header.get("kid")
                if kid and not any(k.get("kid") == kid for k in jwks.get("keys", [])):
                    jwks = _fetch_cognito_jwks(
                        settings.cognito_region, settings.cognito_user_pool_id, force_refresh=True
                    )
                issuer = f"https://cognito-idp.{settings.cognito_region}.amazonaws.com/{settings.cognito_user_pool_id}"
                claims = jwt.decode(
                    token,
                    jwks,
                    algorithms=["RS256"],
                    audience=settings.cognito_app_client_id or None,
                    issuer=issuer,
                    options={"verify_aud": bool(settings.cognito_app_client_id), "require_exp": True},
                )
                if claims.get("token_use") not in ("access", "id"):
                    return None
                sub = claims.get("sub")
                email = (claims.get("email") or "").strip().lower()
                if sub:
                    user = db.execute(select(User).where(User.cognito_sub == sub)).scalar_one_or_none()
                    if user:
                        return user
                if email:
                    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
                    if user:
                        if sub and not user.cognito_sub:
                            user.cognito_sub = sub
                            db.commit()
                        return user
            except JWTError:
                pass

    return None


def generate_password_reset(db: Session, user: User) -> str:
    settings = get_settings()
    raw_token = secrets.token_urlsafe(24)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    reset_row = PasswordResetToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=utc_now() + timedelta(minutes=settings.password_reset_expire_minutes),
    )
    db.add(reset_row)
    db.flush()
    return raw_token


def verify_and_consume_password_reset(
    db: Session,
    email: str,
    reset_token: str,
    new_password: str,
) -> Optional[User]:
    user = db.execute(select(User).where(User.email == email.strip().lower())).scalar_one_or_none()
    if not user or not user.is_active:
        return None

    token_hash = hashlib.sha256(reset_token.strip().encode("utf-8")).hexdigest()
    token_row = db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
        )
    ).scalar_one_or_none()

    if not token_row:
        return None

    now = utc_now()
    expires = token_row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < now:
        return None

    token_row.used_at = now
    user.password_hash = hash_password(new_password)
    user.token_version = int(user.token_version or 1) + 1
    user.failed_login_attempts = 0
    user.locked_until = None
    db.flush()
    return user


def user_to_response_dict(user: User, org: Optional[Organization] = None) -> dict[str, Any]:
    return {
        "id": user.id,
        "organization_id": user.organization_id,
        "organization_name": org.name if org else "StockShield Organization",
        "store_id": user.store_id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
        "notify_on_critical": user.notify_on_critical,
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
    }
