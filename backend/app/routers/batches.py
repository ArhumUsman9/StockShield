from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.detection.expiry_engine import ExpiryThresholds, classify_expiry_status, run_expiry_scan_for_org
from app.middleware.auth import enforce_store_access, get_client_ip, get_current_org
from app.middleware.rate_limit import enforce_rate_limit, rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import (
    Batch,
    Category,
    ExpiryStatus,
    MovementType,
    Organization,
    Product,
    StockTransaction,
    Store,
    Supplier,
    User,
    UserRole,
)
from app.schemas.common import PaginatedResponse
from app.schemas.inventory import BatchActionRequest, BatchCreateRequest, BatchResponse
from app.services.audit_service import record_audit_log
from app.services.notification_service import dispatch_alert_notification
from app.utils.time import utc_today

router = APIRouter(prefix="/batches", tags=["Batches & Expiry"])


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _to_batch_response(
    batch: Batch,
    product: Product,
    store: Store,
    category: Optional[Category],
    supplier: Optional[Supplier],
) -> BatchResponse:
    days_remaining = (batch.expiry_date - utc_today()).days
    return BatchResponse(
        id=batch.id,
        product_id=product.id,
        product_sku=product.sku,
        product_name=product.name,
        category_name=category.name if category else None,
        store_id=store.id,
        store_code=store.code,
        store_name=store.name,
        supplier_id=batch.supplier_id,
        supplier_name=supplier.name if supplier else None,
        batch_number=batch.batch_number,
        aisle_bin=batch.aisle_bin,
        manufacturing_date=batch.manufacturing_date,
        expiry_date=batch.expiry_date,
        days_remaining=days_remaining,
        purchase_price=batch.purchase_price,
        selling_price=batch.selling_price,
        initial_qty=batch.initial_qty,
        current_qty=batch.current_qty,
        expiry_status=batch.expiry_status,
        quarantined=batch.quarantined,
        markdown_pct=batch.markdown_pct,
        transfer_scheduled=batch.transfer_scheduled,
        created_at=batch.created_at,
        updated_at=batch.updated_at,
    )


@router.get("", response_model=PaginatedResponse[BatchResponse])
def list_batches(
    request: Request,
    store_id: Optional[UUID] = Query(default=None),
    product_id: Optional[UUID] = Query(default=None),
    expiry_status: Optional[ExpiryStatus] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(require_permission(Permission.BATCH_READ)),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        tier="search" if (search and search.strip()) else "read",
        subject=f"user:{current_user.id}",
    )
    effective_store_id = store_id
    if current_user.role == UserRole.INVENTORY_STAFF and current_user.store_id is not None:
        if store_id is not None:
            enforce_store_access(current_user, store_id)
        effective_store_id = current_user.store_id

    stmt = (
        select(Batch, Product, Store, Category, Supplier)
        .join(Product, Batch.product_id == Product.id)
        .join(Store, Batch.store_id == Store.id)
        .outerjoin(Category, Product.category_id == Category.id)
        .outerjoin(Supplier, Batch.supplier_id == Supplier.id)
        .where(Batch.organization_id == org.id)
    )
    if effective_store_id:
        stmt = stmt.where(Batch.store_id == effective_store_id)
    if product_id:
        stmt = stmt.where(Batch.product_id == product_id)
    if expiry_status:
        stmt = stmt.where(Batch.expiry_status == expiry_status)
    if search and search.strip():
        escaped = _escape_like(search.strip())
        term = f"%{escaped}%"
        stmt = stmt.where(
            or_(
                Batch.batch_number.ilike(term, escape="\\"),
                Product.name.ilike(term, escape="\\"),
                Product.sku.ilike(term, escape="\\"),
                Batch.aisle_bin.ilike(term, escape="\\"),
            )
        )

    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    rows = db.execute(
        stmt.order_by(Batch.expiry_date.asc(), Batch.batch_number.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[_to_batch_response(b, p, s, c, sup) for b, p, s, c, sup in rows],
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.BATCH_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    enforce_store_access(current_user, payload.store_id)

    product = db.execute(
        select(Product).where(Product.id == payload.product_id, Product.organization_id == org.id)
    ).scalar_one_or_none()
    if not product or product.is_archived:
        raise HTTPException(status_code=404, detail="Active product not found.")

    store = db.execute(
        select(Store).where(Store.id == payload.store_id, Store.organization_id == org.id)
    ).scalar_one_or_none()
    if not store:
        raise HTTPException(status_code=404, detail="Store not found.")

    if payload.supplier_id is not None:
        sup_check = db.execute(
            select(Supplier).where(Supplier.id == payload.supplier_id, Supplier.organization_id == org.id)
        ).scalar_one_or_none()
        if not sup_check:
            raise HTTPException(status_code=404, detail="Supplier not found.")

    batch_num = payload.batch_number.strip().upper()
    dup = db.execute(
        select(Batch).where(
            Batch.store_id == store.id,
            Batch.product_id == product.id,
            Batch.batch_number == batch_num,
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail=f"Batch '{batch_num}' already exists for this product and store.")

    thresholds = ExpiryThresholds(
        safe_min_days=org.safe_min_days,
        upcoming_min_days=org.upcoming_min_days,
        warning_min_days=org.warning_min_days,
        critical_min_days=org.critical_min_days,
    )
    exp_status, _ = classify_expiry_status(payload.expiry_date, utc_today(), thresholds)

    batch = Batch(
        organization_id=org.id,
        store_id=store.id,
        product_id=product.id,
        supplier_id=payload.supplier_id or product.supplier_id,
        batch_number=batch_num,
        aisle_bin=payload.aisle_bin.strip(),
        manufacturing_date=payload.manufacturing_date,
        expiry_date=payload.expiry_date,
        purchase_price=payload.purchase_price,
        selling_price=payload.selling_price,
        initial_qty=payload.initial_qty,
        current_qty=payload.initial_qty,
        expiry_status=exp_status,
        quarantined=(exp_status == ExpiryStatus.EXPIRED),
    )
    db.add(batch)
    db.flush()

    if payload.initial_qty > 0:
        db.add(
            StockTransaction(
                organization_id=org.id,
                store_id=store.id,
                product_id=product.id,
                batch_id=batch.id,
                performed_by_id=current_user.id,
                movement_type=MovementType.STOCK_IN,
                quantity_delta=payload.initial_qty,
                quantity_before=0,
                quantity_after=payload.initial_qty,
                unit_cost_snapshot=payload.purchase_price,
                reason_code="batch_receiving",
                notes=f"Initial receipt of batch {batch.batch_number}",
                reference_no=f"RCV-{batch.batch_number}",
                risk_score=0,
                risk_level="low",
                triggered_rules=[],
            )
        )

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="batch.created",
        entity_type="batch",
        entity_id=batch.id,
        details={"batch_number": batch.batch_number, "initial_qty": batch.initial_qty, "expiry_status": exp_status.value},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(batch)

    cat = db.get(Category, product.category_id) if product.category_id else None
    sup = db.get(Supplier, batch.supplier_id) if batch.supplier_id else None
    return _to_batch_response(batch, product, store, cat, sup)


@router.post("/scan-expiry")
def trigger_expiry_scan(
    request: Request,
    current_user: User = Depends(require_permission(Permission.BATCH_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    result = run_expiry_scan_for_org(db, org, utc_today())
    for alert in result["new_alerts"]:
        dispatch_alert_notification(db, org, alert)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="expiry.scan_executed",
        entity_type="organization",
        entity_id=org.id,
        details={
            "updated_batches": result["updated_batches"],
            "new_alerts_count": result["new_alerts_count"],
            "estimated_expired_loss": result["estimated_expired_loss"],
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {
        "updated_batches": result["updated_batches"],
        "new_alerts_count": result["new_alerts_count"],
        "estimated_expired_loss": result["estimated_expired_loss"],
    }


@router.post("/{batch_id}/action", response_model=BatchResponse)
def perform_batch_action(
    batch_id: UUID,
    payload: BatchActionRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.BATCH_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    batch = db.execute(
        select(Batch).where(Batch.id == batch_id, Batch.organization_id == org.id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")

    enforce_store_access(current_user, batch.store_id)

    if payload.action == "quarantine":
        batch.quarantined = True
    elif payload.action == "unquarantine":
        batch.quarantined = False
    elif payload.action == "markdown_30":
        batch.markdown_pct = 30
        batch.selling_price = (batch.selling_price * Decimal("0.70")).quantize(Decimal("0.01"))
    elif payload.action == "schedule_transfer":
        batch.transfer_scheduled = True

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action=f"batch.{payload.action}",
        entity_type="batch",
        entity_id=batch.id,
        details={"batch_number": batch.batch_number},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(batch)

    product = db.get(Product, batch.product_id)
    store = db.get(Store, batch.store_id)
    cat = db.get(Category, product.category_id) if product and product.category_id else None
    sup = db.get(Supplier, batch.supplier_id) if batch.supplier_id else None
    return _to_batch_response(batch, product, store, cat, sup)
