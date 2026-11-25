import logging
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum
from sqlalchemy import text

from app.config.database import SessionLocal
from app.config.settings import get_settings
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

logger = logging.getLogger("stockshield.api")
settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/api/v1/docs",
    openapi_url="/api/v1/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled error in StockShield API: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal server error occurred."},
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
