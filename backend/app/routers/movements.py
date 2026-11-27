from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import enforce_store_access, get_client_ip, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import (
    Batch,
    MovementType,
    Organization,
    Product,
    StockTransaction,
    Store,
    User,
    UserRole,
)
from app.schemas.common import PaginatedResponse
from app.schemas.operations import (
    StockMovementCreateRequest,
    StockTransactionResponse,
    StoreTransferRequest,
)
from app.services.stock_service import execute_stock_movement, execute_store_transfer
from app.utils.security import IDEMPOTENCY_KEY_RE

router = APIRouter(prefix="/movements", tags=["Stock Movements"])


def _to_tx_response(
    tx: StockTransaction,
    p: Product,
    b: Batch,
    st: Store,
    u: Optional[User],
) -> StockTransactionResponse:
    return StockTransactionResponse(
        id=tx.id,
        store_id=tx.store_id,
        store_code=st.code,
        product_id=tx.product_id,
        product_sku=p.sku,
        product_name=p.name,
        batch_id=tx.batch_id,
        batch_number=b.batch_number,
        performed_by_email=u.email if u else None,
        movement_type=tx.movement_type,
        quantity_delta=tx.quantity_delta,
        quantity_before=tx.quantity_before,
        quantity_after=tx.quantity_after,
        unit_cost_snapshot=tx.unit_cost_snapshot,
        reason_code=tx.reason_code,
        notes=tx.notes,
        reference_no=tx.reference_no,
        risk_score=tx.risk_score,
        risk_level=tx.risk_level,
        triggered_rules=tx.triggered_rules or [],
        created_at=tx.created_at,
    )


@router.get("", response_model=PaginatedResponse[StockTransactionResponse])
def list_movements(
    store_id: Optional[UUID] = Query(default=None),
    movement_type: Optional[MovementType] = Query(default=None),
    min_risk_score: Optional[int] = Query(default=None, ge=0, le=100),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(require_permission(Permission.MOVEMENT_READ)),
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
        select(StockTransaction, Product, Batch, Store, User)
        .join(Product, StockTransaction.product_id == Product.id)
        .join(Batch, StockTransaction.batch_id == Batch.id)
        .join(Store, StockTransaction.store_id == Store.id)
        .outerjoin(User, StockTransaction.performed_by_id == User.id)
        .where(StockTransaction.organization_id == org.id)
    )
    if effective_store_id:
        stmt = stmt.where(StockTransaction.store_id == effective_store_id)
    if movement_type:
        stmt = stmt.where(StockTransaction.movement_type == movement_type)
    if min_risk_score is not None:
        stmt = stmt.where(StockTransaction.risk_score >= min_risk_score)

    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    rows = db.execute(
        stmt.order_by(StockTransaction.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[_to_tx_response(tx, p, b, st, u) for tx, p, b, st, u in rows],
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=StockTransactionResponse, status_code=status.HTTP_201_CREATED)
def record_movement(
    payload: StockMovementCreateRequest,
    request: Request,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    current_user: User = Depends(require_permission(Permission.MOVEMENT_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    idem_key = payload.idempotency_key or idempotency_key_header
    if idem_key is not None:
        idem_key = idem_key.strip()
        if not IDEMPOTENCY_KEY_RE.match(idem_key):
            raise HTTPException(status_code=422, detail="Invalid Idempotency-Key format.")

    batch = db.execute(
        select(Batch).where(Batch.id == payload.batch_id, Batch.organization_id == org.id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Inventory batch not found.")
    enforce_store_access(current_user, batch.store_id)

    tx = execute_stock_movement(
        db,
        org=org,
        actor=current_user,
        batch_id=payload.batch_id,
        movement_type=payload.movement_type,
        quantity=payload.quantity,
        adjustment_direction=payload.adjustment_direction,
        reason_code=payload.reason_code,
        notes=payload.notes,
        reference_no=payload.reference_no,
        idempotency_key=idem_key,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(tx)

    product = db.get(Product, tx.product_id)
    store = db.get(Store, tx.store_id)
    return _to_tx_response(tx, product, batch, store, current_user)


@router.post("/transfer", status_code=status.HTTP_201_CREATED)
def transfer_between_stores(
    payload: StoreTransferRequest,
    request: Request,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    current_user: User = Depends(require_permission(Permission.MOVEMENT_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    idem_key = payload.idempotency_key or idempotency_key_header
    if idem_key is not None:
        idem_key = idem_key.strip()
        if not IDEMPOTENCY_KEY_RE.match(idem_key):
            raise HTTPException(status_code=422, detail="Invalid Idempotency-Key format.")

    batch = db.execute(
        select(Batch).where(Batch.id == payload.source_batch_id, Batch.organization_id == org.id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Source batch not found.")
    enforce_store_access(current_user, batch.store_id)

    out_tx, in_tx = execute_store_transfer(
        db,
        org=org,
        actor=current_user,
        source_batch_id=payload.source_batch_id,
        destination_store_id=payload.destination_store_id,
        quantity=payload.quantity,
        notes=payload.notes,
        idempotency_key=idem_key,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {
        "reference_no": out_tx.reference_no,
        "outbound_transaction_id": str(out_tx.id),
        "inbound_transaction_id": str(in_tx.id),
    }
