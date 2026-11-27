from decimal import Decimal
from typing import List, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.detection.loss_engine import compute_expected_qty_at_cutoff, evaluate_stock_variance
from app.middleware.auth import enforce_store_access, get_client_ip, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import (
    Alert,
    AlertHistory,
    AlertSeverity,
    AlertStatus,
    AlertType,
    Batch,
    Organization,
    Product,
    StockCount,
    StockCountItem,
    StockCountStatus,
    Store,
    User,
    UserRole,
)
from app.schemas.operations import (
    StockCountCreateRequest,
    StockCountItemResponse,
    StockCountResponse,
    StockCountSubmitRequest,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import dispatch_alert_notification
from app.utils.time import utc_now

router = APIRouter(tags=["Stock Counts & Discrepancies"])


def _build_count_response(db: Session, sc: StockCount) -> StockCountResponse:
    store = db.get(Store, sc.store_id)
    rows = db.execute(
        select(StockCountItem, Batch, Product)
        .join(Batch, StockCountItem.batch_id == Batch.id)
        .join(Product, Batch.product_id == Product.id)
        .where(StockCountItem.stock_count_id == sc.id)
        .order_by(Product.sku.asc(), Batch.batch_number.asc())
    ).all()
    items = [
        StockCountItemResponse(
            id=item.id,
            batch_id=item.batch_id,
            product_sku=prod.sku,
            product_name=prod.name,
            batch_number=batch.batch_number,
            aisle_bin=batch.aisle_bin,
            expected_qty=item.expected_qty,
            physical_qty=item.physical_qty,
            variance_qty=item.variance_qty,
            financial_impact=item.financial_impact,
            discrepancy_type=item.discrepancy_type,
        )
        for item, batch, prod in rows
    ]
    return StockCountResponse(
        id=sc.id,
        store_id=sc.store_id,
        store_code=store.code if store else "",
        store_name=store.name if store else "",
        session_code=sc.session_code,
        cutoff_at=sc.cutoff_at,
        status=sc.status,
        notes=sc.notes,
        completed_at=sc.completed_at,
        created_at=sc.created_at,
        items=items,
    )


@router.get("/stock-counts", response_model=List[StockCountResponse])
def list_stock_counts(
    store_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(require_permission(Permission.STOCK_COUNT_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    effective_store_id = store_id
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        if store_id is not None:
            enforce_store_access(current_user, store_id)
        effective_store_id = current_user.store_id

    stmt = select(StockCount).where(StockCount.organization_id == org.id)
    if effective_store_id:
        stmt = stmt.where(StockCount.store_id == effective_store_id)
    counts = db.execute(stmt.order_by(StockCount.created_at.desc()).limit(50)).scalars().all()
    return [_build_count_response(db, sc) for sc in counts]


@router.post("/stock-counts", response_model=StockCountResponse, status_code=status.HTTP_201_CREATED)
def create_stock_count(
    payload: StockCountCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.STOCK_COUNT_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    enforce_store_access(current_user, payload.store_id)
    store = db.execute(
        select(Store).where(Store.id == payload.store_id, Store.organization_id == org.id)
    ).scalar_one_or_none()
    if not store:
        raise HTTPException(status_code=404, detail="Store not found.")

    batch_stmt = select(Batch).where(
        Batch.organization_id == org.id,
        Batch.store_id == store.id,
    )
    if payload.batch_ids:
        batch_stmt = batch_stmt.where(Batch.id.in_(payload.batch_ids))
    batches = db.execute(batch_stmt.order_by(Batch.expiry_date.asc())).scalars().all()
    if not batches:
        raise HTTPException(status_code=400, detail="No inventory batches found in this store to count.")

    cutoff_at = utc_now()
    session_code = f"CC-{cutoff_at.strftime('%Y%m%d')}-{str(uuid4())[:6].upper()}"
    sc = StockCount(
        organization_id=org.id,
        store_id=store.id,
        created_by_id=current_user.id,
        session_code=session_code,
        cutoff_at=cutoff_at,
        status=StockCountStatus.IN_PROGRESS,
        notes=payload.notes.strip(),
    )
    db.add(sc)
    db.flush()

    for b in batches:
        expected_qty = compute_expected_qty_at_cutoff(db, b, cutoff_at)
        db.add(
            StockCountItem(
                stock_count_id=sc.id,
                batch_id=b.id,
                expected_qty=expected_qty,
                discrepancy_type="pending",
            )
        )

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="stock_count.started",
        entity_type="stock_count",
        entity_id=sc.id,
        details={"session_code": sc.session_code, "store_code": store.code, "batch_count": len(batches)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(sc)
    return _build_count_response(db, sc)


@router.post("/stock-counts/{count_id}/submit", response_model=StockCountResponse)
def submit_stock_count(
    count_id: UUID,
    payload: StockCountSubmitRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.STOCK_COUNT_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    sc = db.execute(
        select(StockCount).where(StockCount.id == count_id, StockCount.organization_id == org.id)
    ).scalar_one_or_none()
    if not sc:
        raise HTTPException(status_code=404, detail="Stock count session not found.")
    enforce_store_access(current_user, sc.store_id)
    if sc.status == StockCountStatus.COMPLETED:
        raise HTTPException(status_code=409, detail="Stock count session is already completed.")

    items_by_batch = {item.batch_id: item for item in sc.items}
    shortages_found = 0

    for submitted in payload.items:
        item = items_by_batch.get(submitted.batch_id)
        if not item:
            raise HTTPException(
                status_code=404,
                detail=f"Batch {submitted.batch_id} is not part of this count session.",
            )
        batch = db.get(Batch, item.batch_id)
        product = db.get(Product, batch.product_id) if batch else None
        expected = compute_expected_qty_at_cutoff(db, batch, sc.cutoff_at)
        item.expected_qty = expected

        variance, disc_type, impact = evaluate_stock_variance(
            expected_qty=expected,
            physical_qty=submitted.physical_qty,
            unit_cost=batch.purchase_price if batch else Decimal("0.00"),
        )
        item.physical_qty = submitted.physical_qty
        item.variance_qty = variance
        item.discrepancy_type = disc_type
        item.financial_impact = impact

        if disc_type == "shortage":
            shortages_found += 1
            dedupe_key = f"shortage:{sc.id}:{batch.id}"
            existing_alert = db.execute(
                select(Alert).where(
                    Alert.organization_id == org.id,
                    Alert.active_dedupe_key == dedupe_key,
                )
            ).scalar_one_or_none()
            if existing_alert is None:
                severity = (
                    AlertSeverity.CRITICAL
                    if impact >= Decimal("500.00") or abs(variance) >= 15
                    else AlertSeverity.HIGH
                )
                alert = Alert(
                    organization_id=org.id,
                    store_id=sc.store_id,
                    batch_id=batch.id,
                    alert_type=AlertType.STOCK_SHORTAGE,
                    severity=severity,
                    status=AlertStatus.OPEN,
                    active_dedupe_key=dedupe_key,
                    title=f"Cycle Count Shortage ({variance} units): {product.name if product else batch.batch_number}",
                    message=(
                        f"Session {sc.session_code} counted {submitted.physical_qty} vs "
                        f"{expected} expected on batch {batch.batch_number} (${impact:.2f} variance)."
                    ),
                    risk_score=65 if severity == AlertSeverity.CRITICAL else 45,
                    triggered_rules=[
                        {
                            "rule": "Physical count variance",
                            "points": 45,
                            "detail": f"Shortage of {abs(variance)} unit(s) against snapshot cutoff {sc.cutoff_at.isoformat()}.",
                        }
                    ],
                    financial_exposure=impact,
                )
                db.add(alert)
                db.flush()
                db.add(
                    AlertHistory(
                        alert_id=alert.id,
                        actor_id=current_user.id,
                        from_status="none",
                        to_status=AlertStatus.OPEN.value,
                        note=f"Detected during cycle count session {sc.session_code}.",
                    )
                )
                dispatch_alert_notification(db, org, alert)

    if payload.complete_session:
        sc.status = StockCountStatus.COMPLETED
        sc.completed_at = utc_now()

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="stock_count.submitted",
        entity_type="stock_count",
        entity_id=sc.id,
        details={
            "session_code": sc.session_code,
            "items_submitted": len(payload.items),
            "shortages_found": shortages_found,
            "completed": payload.complete_session,
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(sc)
    return _build_count_response(db, sc)


@router.get("/discrepancies")
def list_discrepancies(
    store_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(require_permission(Permission.STOCK_COUNT_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    effective_store_id = store_id
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        if store_id is not None:
            enforce_store_access(current_user, store_id)
        effective_store_id = current_user.store_id

    stmt = (
        select(StockCountItem, StockCount, Batch, Product, Store)
        .join(StockCount, StockCountItem.stock_count_id == StockCount.id)
        .join(Batch, StockCountItem.batch_id == Batch.id)
        .join(Product, Batch.product_id == Product.id)
        .join(Store, StockCount.store_id == Store.id)
        .where(
            StockCount.organization_id == org.id,
            StockCountItem.discrepancy_type.in_(["shortage", "excess"]),
        )
        .order_by(StockCount.created_at.desc())
        .limit(200)
    )
    if effective_store_id:
        stmt = stmt.where(StockCount.store_id == effective_store_id)

    rows = db.execute(stmt).all()
    return [
        {
            "id": str(item.id),
            "stock_count_id": str(sc.id),
            "session_code": sc.session_code,
            "cutoff_at": sc.cutoff_at.isoformat(),
            "store_code": st.code,
            "store_name": st.name,
            "product_sku": prod.sku,
            "product_name": prod.name,
            "batch_number": b.batch_number,
            "expected_qty": item.expected_qty,
            "physical_qty": item.physical_qty,
            "variance_qty": item.variance_qty,
            "discrepancy_type": item.discrepancy_type,
            "financial_impact": float(item.financial_impact),
        }
        for item, sc, b, prod, st in rows
    ]
