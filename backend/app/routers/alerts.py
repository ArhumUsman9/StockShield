from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import enforce_store_access, get_client_ip, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, has_permission, require_permission
from app.models.entities import (
    Alert,
    AlertHistory,
    AlertSeverity,
    AlertStatus,
    AlertType,
    Approval,
    ApprovalStatus,
    Batch,
    Organization,
    Product,
    Store,
    User,
    UserRole,
)
from app.schemas.operations import (
    AlertHistoryResponse,
    AlertResponse,
    AlertUpdateRequest,
    ApprovalCreateRequest,
    ApprovalResponse,
    ApprovalReviewRequest,
)
from app.services.audit_service import record_audit_log
from app.services.stock_service import request_adjustment_approval, review_approval
from app.utils.security import log_security_event
from app.utils.time import utc_now

router = APIRouter(tags=["Alerts & Approvals"])


def _to_alert_response(db: Session, a: Alert) -> AlertResponse:
    st = db.get(Store, a.store_id) if a.store_id else None
    b = db.get(Batch, a.batch_id) if a.batch_id else None
    p = db.get(Product, b.product_id) if b else None
    assignee = db.get(User, a.assigned_to_id) if a.assigned_to_id else None

    hist_rows = db.execute(
        select(AlertHistory, User)
        .outerjoin(User, AlertHistory.actor_id == User.id)
        .where(AlertHistory.alert_id == a.id)
        .order_by(AlertHistory.created_at.desc())
    ).all()

    return AlertResponse(
        id=a.id,
        store_id=a.store_id,
        store_code=st.code if st else None,
        batch_id=a.batch_id,
        batch_number=b.batch_number if b else None,
        product_sku=p.sku if p else None,
        product_name=p.name if p else None,
        transaction_id=a.transaction_id,
        assigned_to_id=a.assigned_to_id,
        assigned_to_email=assignee.email if assignee else None,
        alert_type=a.alert_type,
        severity=a.severity,
        status=a.status,
        title=a.title,
        message=a.message,
        risk_score=a.risk_score,
        triggered_rules=a.triggered_rules or [],
        financial_exposure=a.financial_exposure,
        is_read=a.is_read,
        created_at=a.created_at,
        resolved_at=a.resolved_at,
        history=[
            AlertHistoryResponse(
                id=h.id,
                from_status=h.from_status,
                to_status=h.to_status,
                note=h.note,
                actor_email=u.email if u else "system",
                created_at=h.created_at,
            )
            for h, u in hist_rows
        ],
    )


@router.get("/alerts", response_model=List[AlertResponse])
def list_alerts(
    alert_type: Optional[AlertType] = Query(default=None),
    severity: Optional[AlertSeverity] = Query(default=None),
    status_filter: Optional[AlertStatus] = Query(default=None, alias="status"),
    store_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(require_permission(Permission.ALERT_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    effective_store_id = store_id
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        if store_id is not None:
            enforce_store_access(current_user, store_id)
        effective_store_id = current_user.store_id

    stmt = select(Alert).where(Alert.organization_id == org.id)
    if effective_store_id:
        stmt = stmt.where(Alert.store_id == effective_store_id)
    if alert_type:
        stmt = stmt.where(Alert.alert_type == alert_type)
    if severity:
        stmt = stmt.where(Alert.severity == severity)
    if status_filter:
        stmt = stmt.where(Alert.status == status_filter)

    alerts = db.execute(
        stmt.order_by(Alert.created_at.desc()).limit(150)
    ).scalars().all()
    return [_to_alert_response(db, a) for a in alerts]


@router.patch("/alerts/{alert_id}", response_model=AlertResponse)
def update_alert(
    alert_id: UUID,
    payload: AlertUpdateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.ALERT_TRIAGE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    alert = db.execute(
        select(Alert).where(Alert.id == alert_id, Alert.organization_id == org.id)
    ).scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    enforce_store_access(current_user, alert.store_id)

    prev_status = alert.status.value
    if payload.is_read is not None:
        alert.is_read = payload.is_read
    if payload.assigned_to_id is not None:
        assignee = db.execute(
            select(User).where(
                User.id == payload.assigned_to_id, User.organization_id == org.id
            )
        ).scalar_one_or_none()
        if not assignee:
            raise HTTPException(status_code=404, detail="Assigned user not found.")
        alert.assigned_to_id = assignee.id

    if payload.status is not None and payload.status != alert.status:
        if payload.status in (AlertStatus.RESOLVED, AlertStatus.FALSE_POSITIVE):
            if not has_permission(current_user, Permission.ALERT_RESOLVE):
                log_security_event(
                    "rbac.alert_resolve_denied",
                    severity="HIGH",
                    request_id=getattr(request.state, "request_id", ""),
                    ip_address=get_client_ip(request),
                    user_id=str(current_user.id),
                    org_id=str(org.id),
                    status_code=status.HTTP_403_FORBIDDEN,
                )
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only Managers, Auditors, or Super Admins can close investigations.",
                )
            alert.resolved_at = utc_now()
            alert.active_dedupe_key = None
            alert.is_read = True
        alert.status = payload.status
        db.add(
            AlertHistory(
                alert_id=alert.id,
                actor_id=current_user.id,
                from_status=prev_status,
                to_status=payload.status.value,
                note=payload.note.strip() or f"Status updated by {current_user.email}",
            )
        )
    elif payload.note.strip():
        db.add(
            AlertHistory(
                alert_id=alert.id,
                actor_id=current_user.id,
                from_status=prev_status,
                to_status=alert.status.value,
                note=payload.note.strip(),
            )
        )

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="alert.updated",
        entity_type="alert",
        entity_id=alert.id,
        details={"from_status": prev_status, "to_status": alert.status.value},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(alert)
    return _to_alert_response(db, alert)


def _to_approval_response(db: Session, apr: Approval) -> ApprovalResponse:
    st = db.get(Store, apr.store_id)
    b = db.get(Batch, apr.batch_id)
    p = db.get(Product, b.product_id) if b else None
    req_u = db.get(User, apr.requested_by_id) if apr.requested_by_id else None
    rev_u = db.get(User, apr.reviewed_by_id) if apr.reviewed_by_id else None
    return ApprovalResponse(
        id=apr.id,
        store_id=apr.store_id,
        store_code=st.code if st else "",
        batch_id=apr.batch_id,
        batch_number=b.batch_number if b else "",
        product_sku=p.sku if p else "",
        product_name=p.name if p else "",
        requested_by_email=req_u.email if req_u else None,
        reviewed_by_email=rev_u.email if rev_u else None,
        requested_delta=apr.requested_delta,
        reason_code=apr.reason_code,
        notes=apr.notes,
        status=apr.status,
        rejection_reason=apr.rejection_reason,
        risk_score=apr.risk_score,
        triggered_rules=apr.triggered_rules or [],
        created_at=apr.created_at,
        reviewed_at=apr.reviewed_at,
    )


@router.get("/approvals", response_model=List[ApprovalResponse])
def list_approvals(
    status_filter: Optional[ApprovalStatus] = Query(default=None, alias="status"),
    current_user: User = Depends(require_permission(Permission.APPROVAL_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    stmt = select(Approval).where(Approval.organization_id == org.id)
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        stmt = stmt.where(Approval.store_id == current_user.store_id)
    if status_filter:
        stmt = stmt.where(Approval.status == status_filter)
    approvals = db.execute(stmt.order_by(Approval.created_at.desc()).limit(100)).scalars().all()
    return [_to_approval_response(db, apr) for apr in approvals]


@router.post("/approvals", response_model=ApprovalResponse, status_code=status.HTTP_201_CREATED)
def create_approval_request(
    payload: ApprovalCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.APPROVAL_REQUEST)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    batch = db.execute(
        select(Batch).where(Batch.id == payload.batch_id, Batch.organization_id == org.id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")
    enforce_store_access(current_user, batch.store_id)

    apr = request_adjustment_approval(
        db,
        org=org,
        actor=current_user,
        batch_id=payload.batch_id,
        requested_delta=payload.requested_delta,
        reason_code=payload.reason_code,
        notes=payload.notes,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(apr)
    return _to_approval_response(db, apr)


@router.post("/approvals/{approval_id}/review", response_model=ApprovalResponse)
def review_approval_request(
    approval_id: UUID,
    payload: ApprovalReviewRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.APPROVAL_REVIEW)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    apr = review_approval(
        db,
        org=org,
        reviewer=current_user,
        approval_id=approval_id,
        decision=payload.decision,
        rejection_reason=payload.rejection_reason,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(apr)
    return _to_approval_response(db, apr)
