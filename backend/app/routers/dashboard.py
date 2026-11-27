from datetime import timedelta
from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import enforce_store_access, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import (
    Alert,
    AlertStatus,
    AlertType,
    Approval,
    ApprovalStatus,
    Batch,
    ExpiryStatus,
    Organization,
    Product,
    StockTransaction,
    Store,
    User,
    UserRole,
)
from app.routers.alerts import _to_alert_response
from app.routers.movements import _to_tx_response
from app.schemas.operations import DashboardSummaryResponse
from app.utils.time import utc_today

router = APIRouter(prefix="/dashboard", tags=["Dashboard Telemetry"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    store_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(require_permission(Permission.DASHBOARD_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    effective_store_id = store_id
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        if store_id is not None:
            enforce_store_access(current_user, store_id)
        effective_store_id = current_user.store_id

    total_products = db.execute(
        select(func.count(Product.id)).where(
            Product.organization_id == org.id,
            Product.is_archived.is_(False),
        )
    ).scalar_one()

    batch_stmt = select(Batch).where(Batch.organization_id == org.id)
    if effective_store_id:
        batch_stmt = batch_stmt.where(Batch.store_id == effective_store_id)
    batches = db.execute(batch_stmt).scalars().all()

    total_qty = 0
    total_val = Decimal("0.00")
    expired_batches_count = 0
    expired_val = Decimal("0.00")
    expiring_soon_count = 0
    expiring_soon_val = Decimal("0.00")
    critical_expiry_count = 0

    dist = {
        status.value: {"batches": 0, "units": 0, "value": 0.0}
        for status in ExpiryStatus
    }

    for b in batches:
        val = Decimal(b.current_qty) * b.purchase_price
        total_qty += b.current_qty
        total_val += val

        tier = b.expiry_status.value
        dist[tier]["batches"] += 1
        dist[tier]["units"] += b.current_qty
        dist[tier]["value"] = round(dist[tier]["value"] + float(val), 2)

        if b.expiry_status == ExpiryStatus.EXPIRED and b.current_qty > 0:
            expired_batches_count += 1
            expired_val += val
        elif b.expiry_status in (ExpiryStatus.CRITICAL, ExpiryStatus.WARNING) and b.current_qty > 0:
            expiring_soon_count += 1
            expiring_soon_val += val
            if b.expiry_status == ExpiryStatus.CRITICAL:
                critical_expiry_count += 1

    alert_stmt = select(Alert).where(
        Alert.organization_id == org.id,
        Alert.status.in_([AlertStatus.OPEN, AlertStatus.IN_REVIEW]),
    )
    if effective_store_id:
        alert_stmt = alert_stmt.where(Alert.store_id == effective_store_id)
    open_alerts = db.execute(
        alert_stmt.order_by(Alert.risk_score.desc(), Alert.financial_exposure.desc())
    ).scalars().all()

    shortages_count = sum(1 for a in open_alerts if a.alert_type == AlertType.STOCK_SHORTAGE)
    suspicious_count = sum(
        1 for a in open_alerts
        if a.alert_type in (AlertType.SUSPICIOUS_ADJUSTMENT, AlertType.UNUSUAL_ACTIVITY)
    )

    apr_stmt = select(func.count(Approval.id)).where(
        Approval.organization_id == org.id,
        Approval.status == ApprovalStatus.PENDING,
    )
    if effective_store_id:
        apr_stmt = apr_stmt.where(Approval.store_id == effective_store_id)
    pending_approvals_count = db.execute(apr_stmt).scalar_one()

    stores = db.execute(
        select(Store).where(Store.organization_id == org.id).order_by(Store.code.asc())
    ).scalars().all()

    store_risk_matrix = []
    for st in stores:
        st_batches = [b for b in batches if b.store_id == st.id] if not effective_store_id or effective_store_id == st.id else []
        if effective_store_id and effective_store_id != st.id:
            continue
        st_units = sum(b.current_qty for b in st_batches)
        st_val = sum(float(Decimal(b.current_qty) * b.purchase_price) for b in st_batches)
        st_risk_val = sum(
            float(Decimal(b.current_qty) * b.purchase_price)
            for b in st_batches
            if b.expiry_status in (ExpiryStatus.EXPIRED, ExpiryStatus.CRITICAL, ExpiryStatus.WARNING)
        )
        st_alerts = [a for a in open_alerts if a.store_id == st.id]
        max_risk = max((a.risk_score for a in st_alerts), default=0)
        store_risk_matrix.append(
            {
                "store_id": str(st.id),
                "store_code": st.code,
                "store_name": st.name,
                "region": st.region,
                "total_units": st_units,
                "inventory_value": round(st_val, 2),
                "at_risk_value": round(st_risk_val, 2),
                "open_alerts": len(st_alerts),
                "highest_risk_score": max_risk,
            }
        )

    tx_stmt = (
        select(StockTransaction, Product, Batch, Store, User)
        .join(Product, StockTransaction.product_id == Product.id)
        .join(Batch, StockTransaction.batch_id == Batch.id)
        .join(Store, StockTransaction.store_id == Store.id)
        .outerjoin(User, StockTransaction.performed_by_id == User.id)
        .where(StockTransaction.organization_id == org.id)
    )
    if effective_store_id:
        tx_stmt = tx_stmt.where(StockTransaction.store_id == effective_store_id)
    recent_rows = db.execute(tx_stmt.order_by(StockTransaction.created_at.desc()).limit(10)).all()

    today = utc_today()
    start_day = today - timedelta(days=6)
    all_7d_tx = db.execute(
        select(StockTransaction).where(
            StockTransaction.organization_id == org.id,
            *(
                [StockTransaction.store_id == effective_store_id]
                if effective_store_id
                else []
            ),
        )
    ).scalars().all()

    trends = []
    for offset in range(7):
        day = start_day + timedelta(days=offset)
        day_txs = [tx for tx in all_7d_tx if tx.created_at.date() == day]
        inbound = sum(tx.quantity_delta for tx in day_txs if tx.quantity_delta > 0)
        outbound = sum(abs(tx.quantity_delta) for tx in day_txs if tx.quantity_delta < 0)
        flagged = sum(1 for tx in day_txs if tx.risk_score >= 51)
        at_risk = sum(
            float(Decimal(abs(tx.quantity_delta)) * tx.unit_cost_snapshot)
            for tx in day_txs
            if tx.risk_score >= 51 or tx.quantity_delta < 0
        )
        trends.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%b %d"),
                "inbound_units": inbound,
                "outbound_units": outbound,
                "flagged_events": flagged,
                "at_risk_value": round(at_risk, 2),
            }
        )

    return DashboardSummaryResponse(
        total_products=int(total_products or 0),
        total_inventory_quantity=total_qty,
        total_inventory_value=total_val.quantize(Decimal("0.01")),
        expired_batches_count=expired_batches_count,
        expired_inventory_value=expired_val.quantize(Decimal("0.01")),
        expiring_soon_count=expiring_soon_count,
        expiring_soon_value=expiring_soon_val.quantize(Decimal("0.01")),
        critical_expiry_count=critical_expiry_count,
        stock_shortages_count=shortages_count,
        suspicious_adjustments_count=suspicious_count,
        open_alerts_count=len(open_alerts),
        pending_approvals_count=int(pending_approvals_count or 0),
        expiry_distribution=dist,
        store_risk_matrix=store_risk_matrix,
        inventory_trends=trends,
        recent_movements=[_to_tx_response(tx, p, b, st, u) for tx, p, b, st, u in recent_rows],
        priority_alerts=[_to_alert_response(db, a) for a in open_alerts[:10]],
    )
