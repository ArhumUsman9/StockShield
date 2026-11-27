import logging
import re
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum
from sqlalchemy import text

from app.config.database import SessionLocal
from app.config.settings import get_settings
from app.middleware.auth import get_client_ip
from app.routers import (
    alerts,
    auth,
    batches,
    catalog,
    dashboard,
    movements,
    reports,
    stock_counts,
    users,
)
from app.utils.security import log_security_event

logger = logging.getLogger("stockshield.api")
settings = get_settings()

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url=None if settings.environment == "production" else "/api/v1/docs",
    openapi_url=None if settings.environment == "production" else "/api/v1/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
    expose_headers=["X-Request-ID", "Retry-After", "Content-Disposition"],
)


@app.middleware("http")
async def security_and_request_guard(request: Request, call_next):
    incoming_req_id = (request.headers.get("x-request-id") or "").strip()
    request_id = incoming_req_id if _REQUEST_ID_RE.match(incoming_req_id) else str(uuid4())
    request.state.request_id = request_id

    method = request.method.upper()
    content_length_raw = request.headers.get("content-length")
    if content_length_raw:
        try:
            content_length = int(content_length_raw)
        except ValueError:
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"detail": "Invalid Content-Length header."},
                headers={"X-Request-ID": request_id},
            )
        if content_length > settings.max_request_body_bytes:
            log_security_event(
                "http.payload_too_large",
                severity="MEDIUM",
                request_id=request_id,
                ip_address=get_client_ip(request),
                path=request.url.path,
                method=method,
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
            return JSONResponse(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                content={"detail": "Request payload exceeds maximum allowed size."},
                headers={"X-Request-ID": request_id},
            )

    if method in ("POST", "PUT", "PATCH") and request.url.path.startswith(settings.api_v1_prefix):
        body = await request.body()
        if len(body) > settings.max_request_body_bytes:
            log_security_event(
                "http.payload_too_large",
                severity="MEDIUM",
                request_id=request_id,
                ip_address=get_client_ip(request),
                path=request.url.path,
                method=method,
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
            return JSONResponse(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                content={"detail": "Request payload exceeds maximum allowed size."},
                headers={"X-Request-ID": request_id},
            )
        if len(body) > 0:
            content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
            if content_type != "application/json":
                log_security_event(
                    "http.unsupported_media_type",
                    severity="MEDIUM",
                    request_id=request_id,
                    ip_address=get_client_ip(request),
                    path=request.url.path,
                    method=method,
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail=f"Rejected Content-Type '{content_type or 'missing'}'.",
                )
                return JSONResponse(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    content={"detail": "Unsupported Media Type. Expected application/json."},
                    headers={"X-Request-ID": request_id},
                )

    response = await call_next(request)
    response.headers.setdefault("X-Request-ID", request_id)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    request_id = getattr(request.state, "request_id", "")
    safe_errors = []
    for err in exc.errors():
        safe_errors.append(
            {
                "loc": err.get("loc", []),
                "msg": err.get("msg", "Invalid input"),
                "type": err.get("type", "value_error"),
            }
        )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": safe_errors},
        headers={"X-Request-ID": request_id} if request_id else None,
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    headers = dict(exc.headers or {})
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", "")
    logger.exception("Unhandled error in StockShield API [%s]: %s", request_id, exc)
    log_security_event(
        "api.unhandled_exception",
        severity="ERROR",
        request_id=request_id,
        ip_address=get_client_ip(request),
        path=request.url.path,
        method=request.method,
        status_code=500,
        detail="Unhandled server exception",
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal server error occurred."},
        headers={"X-Request-ID": request_id} if request_id else None,
    )


@app.get(f"{settings.api_v1_prefix}/health", tags=["Health"])
def health_check():
    db_ok = False
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    finally:
        db.close()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "environment": settings.environment,
        "auth_mode": settings.auth_mode,
    }


for router in (
    auth.router,
    users.router,
    dashboard.router,
    catalog.router,
    batches.router,
    movements.router,
    stock_counts.router,
    alerts.router,
    reports.router,
):
    app.include_router(router, prefix=settings.api_v1_prefix)


handler = Mangum(app, lifespan="off")
