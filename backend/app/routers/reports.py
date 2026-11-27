from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import get_client_ip, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import AuditLog, NotificationLog, Organization, User
from app.schemas.inventory import OrganizationSettingsResponse, OrganizationSettingsUpdateRequest
from app.schemas.operations import AuditLogResponse
from app.services.audit_service import record_audit_log
from app.services.report_service import (
    REPORT_TYPES,
    build_report_dataset,
    maybe_upload_report_to_s3,
    render_csv_bytes,
    render_pdf_bytes,
)
from app.utils.security import log_security_event, sanitize_filename

router = APIRouter(tags=["Reports, Audit & Settings"])


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/reports/catalog")
def list_report_catalog(
    _user: User = Depends(require_permission(Permission.DASHBOARD_READ)),
    _rl: User = Depends(rate_limit_user("read")),
):
    return [
        {"key": k, "title": v, "formats": ["csv", "pdf"]}
        for k, v in REPORT_TYPES.items()
    ]


@router.get("/reports/export")
def export_report(
    request: Request,
    report_type: str = Query(..., min_length=2, max_length=64, pattern="^[a-z_]+$"),
    format: str = Query(default="csv", pattern="^(csv|pdf)$"),
    current_user: User = Depends(require_permission(Permission.REPORT_EXPORT)),
    _rl: User = Depends(rate_limit_user("reports")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    try:
        title, headers, rows = build_report_dataset(db, org, report_type)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    ext = format.lower()
    filename = sanitize_filename(f"stockshield_{report_type}.{ext}", f"stockshield_report.{ext}")
    if ext == "csv":
        content = render_csv_bytes(headers, rows)
        media_type = "text/csv; charset=utf-8"
    else:
        content = render_pdf_bytes(org.name, title, headers, rows)
        media_type = "application/pdf"

    s3_url = maybe_upload_report_to_s3(org.id, filename, content, media_type)
    ip = get_client_ip(request)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="report.exported",
        entity_type="report",
        entity_id=report_type,
        details={"format": ext, "rows": len(rows), "s3_archived": bool(s3_url)},
        ip_address=ip,
    )
    db.commit()

    log_security_event(
        "report.exported",
        severity="INFO",
        request_id=getattr(request.state, "request_id", ""),
        ip_address=ip,
        user_id=str(current_user.id),
        org_id=str(org.id),
        status_code=200,
        metadata={"report_type": report_type, "format": ext, "rows": len(rows)},
    )

    resp_headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    }
    if s3_url:
        resp_headers["X-StockShield-S3-URL"] = s3_url

    return Response(content=content, media_type=media_type, headers=resp_headers)


@router.get("/audit-logs", response_model=List[AuditLogResponse])
def list_audit_logs(
    action: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=100, ge=1, le=500),
    _current_user: User = Depends(require_permission(Permission.AUDIT_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    stmt = select(AuditLog).where(AuditLog.organization_id == org.id)
    if action and action.strip():
        escaped = _escape_like(action.strip())
        stmt = stmt.where(AuditLog.action.ilike(f"%{escaped}%", escape="\\"))
    return db.execute(stmt.order_by(AuditLog.created_at.desc()).limit(limit)).scalars().all()


@router.get("/notifications/logs")
def list_notification_logs(
    _current_user: User = Depends(require_permission(Permission.AUDIT_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    logs = db.execute(
        select(NotificationLog)
        .where(NotificationLog.organization_id == org.id)
        .order_by(NotificationLog.created_at.desc())
        .limit(100)
    ).scalars().all()
    return [
        {
            "id": str(l.id),
            "channel": l.channel,
            "recipient": l.recipient,
            "subject": l.subject,
            "status": l.status,
            "provider_message_id": l.provider_message_id,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


@router.get("/settings", response_model=OrganizationSettingsResponse)
def get_organization_settings(
    _user: User = Depends(require_permission(Permission.SETTINGS_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
):
    return org


@router.patch("/settings", response_model=OrganizationSettingsResponse)
def update_organization_settings(
    payload: OrganizationSettingsUpdateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.SETTINGS_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    next_safe = payload.safe_min_days if payload.safe_min_days is not None else org.safe_min_days
    next_up = payload.upcoming_min_days if payload.upcoming_min_days is not None else org.upcoming_min_days
    next_warn = payload.warning_min_days if payload.warning_min_days is not None else org.warning_min_days
    next_crit = payload.critical_min_days if payload.critical_min_days is not None else org.critical_min_days

    if not (next_safe > next_up > next_warn > next_crit >= 1):
        raise HTTPException(
            status_code=422,
            detail="Expiry day thresholds must strictly descend: safe > upcoming > warning > critical >= 1.",
        )

    next_start = payload.workday_start_hour if payload.workday_start_hour is not None else org.workday_start_hour
    next_end = payload.workday_end_hour if payload.workday_end_hour is not None else org.workday_end_hour
    if next_end <= next_start:
        raise HTTPException(
            status_code=422,
            detail="workday_end_hour must be greater than workday_start_hour.",
        )

    for field in (
        "name",
        "safe_min_days",
        "upcoming_min_days",
        "warning_min_days",
        "critical_min_days",
        "workday_start_hour",
        "workday_end_hour",
        "large_reduction_threshold_pct",
        "notify_email_enabled",
        "notify_sns_enabled",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(org, field, val.strip() if isinstance(val, str) else val)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="settings.updated",
        entity_type="organization",
        entity_id=org.id,
        details={
            "safe_min_days": org.safe_min_days,
            "upcoming_min_days": org.upcoming_min_days,
            "warning_min_days": org.warning_min_days,
            "large_reduction_threshold_pct": org.large_reduction_threshold_pct,
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(org)
    return org
