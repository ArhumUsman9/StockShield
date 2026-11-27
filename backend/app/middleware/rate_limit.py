from datetime import timedelta, timezone
from math import ceil
from threading import Lock
from typing import Callable, Optional

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.config.settings import get_settings
from app.middleware.auth import get_client_ip, get_current_user
from app.models.entities import RateLimitBucket, User
from app.utils.security import log_security_event
from app.utils.time import utc_now

_MEMORY_LOCK = Lock()
_MEMORY_COUNTERS: dict[str, tuple[float, int]] = {}


def _as_utc(dt):
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _get_tier_policy(tier: str) -> tuple[int, int]:
    settings = get_settings()
    policies = {
        "login": (settings.login_rate_limit_per_minute, 60),
        "password_reset": (settings.reset_rate_limit_per_15m, 900),
        "register": (settings.register_rate_limit_per_hour, 3600),
        "read": (settings.read_rate_limit_per_minute, 60),
        "mutation": (settings.mutation_rate_limit_per_minute, 60),
        "reports": (settings.report_rate_limit_per_10m, 600),
        "search": (settings.search_rate_limit_per_minute, 60),
    }
    return policies.get(tier, (settings.read_rate_limit_per_minute, 60))


def enforce_rate_limit(
    db: Session,
    request: Request,
    *,
    tier: str,
    subject: Optional[str] = None,
) -> None:
    settings = get_settings()
    if not settings.rate_limit_enabled:
        return

    limit, window_seconds = _get_tier_policy(tier)
    actor_key = subject or f"ip:{get_client_ip(request)}"
    bucket_key = f"{tier}:{actor_key}"[:180]
    now = utc_now()

    for attempt in range(3):
        stmt = select(RateLimitBucket).where(RateLimitBucket.bucket_key == bucket_key)
        if settings.is_postgres:
            stmt = stmt.with_for_update()

        row = db.execute(stmt).scalar_one_or_none()
        if row is None or _as_utc(row.expires_at) <= now:
            if row is None:
                row = RateLimitBucket(
                    bucket_key=bucket_key,
                    window_start=now,
                    request_count=1,
                    expires_at=now + timedelta(seconds=window_seconds),
                )
                db.add(row)
            else:
                row.window_start = now
                row.request_count = 1
                row.expires_at = now + timedelta(seconds=window_seconds)
            try:
                db.commit()
                return
            except IntegrityError:
                db.rollback()
                if attempt == 2:
                    raise
                continue

        if row.request_count >= limit:
            retry_after = max(1, int(ceil((_as_utc(row.expires_at) - now).total_seconds())))
            log_security_event(
                "rate_limit.exceeded",
                severity="HIGH",
                request_id=getattr(request.state, "request_id", ""),
                ip_address=get_client_ip(request),
                user_id=getattr(request.state, "user_id", ""),
                org_id=getattr(request.state, "org_id", ""),
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded on tier '{tier}' ({limit}/{window_seconds}s).",
                metadata={"tier": tier, "retry_after": retry_after},
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait before retrying.",
                headers={"Retry-After": str(retry_after)},
            )

        row.request_count += 1
        db.commit()
        return


def enforce_auth_rate_limit(
    request: Request,
    db: Optional[Session] = None,
    *,
    tier: str = "login",
) -> None:
    if db is not None:
        enforce_rate_limit(db, request, tier=tier)
        return
    # Fallback in-memory check only when invoked without a DB session
    settings = get_settings()
    if not settings.rate_limit_enabled:
        return
    limit, window_seconds = _get_tier_policy(tier)
    now_ts = utc_now().timestamp()
    key = f"{tier}:ip:{get_client_ip(request)}"
    with _MEMORY_LOCK:
        start_ts, count = _MEMORY_COUNTERS.get(key, (now_ts, 0))
        if now_ts - start_ts >= window_seconds:
            _MEMORY_COUNTERS[key] = (now_ts, 1)
            return
        if count >= limit:
            retry_after = max(1, int(ceil(window_seconds - (now_ts - start_ts))))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait before retrying.",
                headers={"Retry-After": str(retry_after)},
            )
        _MEMORY_COUNTERS[key] = (start_ts, count + 1)


def rate_limit_user(tier: str) -> Callable:
    def _dependency(
        request: Request,
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        enforce_rate_limit(db, request, tier=tier, subject=f"user:{current_user.id}")
        return current_user

    return _dependency


def rate_limit_ip(tier: str) -> Callable:
    def _dependency(
        request: Request,
        db: Session = Depends(get_db),
    ) -> None:
        enforce_rate_limit(db, request, tier=tier)

    return _dependency


def reset_rate_limiter(db: Optional[Session] = None) -> None:
    with _MEMORY_LOCK:
        _MEMORY_COUNTERS.clear()
    if db is not None:
        db.execute(delete(RateLimitBucket))
        db.commit()
