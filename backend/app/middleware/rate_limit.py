import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from app.config.settings import get_settings

_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_LOCK = Lock()


def enforce_auth_rate_limit(request: Request) -> None:
    settings = get_settings()
    if settings.environment == "test":
        return

    client_ip = request.client.host if request.client else "unknown"
    key = f"auth:{client_ip}"
    now = time.monotonic()
    window = 60.0

    with _LOCK:
        dq = _BUCKETS[key]
        while dq and now - dq[0] > window:
            dq.popleft()
        if len(dq) >= settings.auth_rate_limit_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait a minute and retry.",
            )
        dq.append(now)


def reset_rate_limiter() -> None:
    with _LOCK:
        _BUCKETS.clear()
