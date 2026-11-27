from decimal import Decimal
from typing import Optional
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.detection.loss_engine import score_transaction_risk
from app.models.entities import (
    Alert,
    AlertHistory,
    AlertSeverity,
    AlertStatus,
    AlertType,
    Approval,
    ApprovalStatus,
    Batch,
    MovementType,
    Organization,
    Product,
    StockTransaction,
    Store,
    User,
    UserRole,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import dispatch_alert_notification
from app.utils.security import log_security_event
from app.utils.time import utc_now


def _resolve_delta(
    movement_type: MovementType,
    quantity: int,
    adjustment_direction: Optional[str],
) -> int:
    if movement_type in (MovementType.STOCK_IN, MovementType.RETURN, MovementType.TRANSFER_IN):
        return quantity
    if movement_type in (
        MovementType.STOCK_OUT,
        MovementType.SALES_DEDUCTION,
        MovementType.DAMAGED,
        MovementType.TRANSFER_OUT,
    ):
        return -quantity
    if movement_type == MovementType.MANUAL_ADJUSTMENT:
        if adjustment_direction == "increase":
            return quantity
        if adjustment_direction == "decrease":
            return -quantity
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="manual_adjustment requires adjustment_direction ('increase' or 'decrease').",
        )
    raise HTTPException(status_code=400, detail="Unsupported movement type.")


def _check_low_stock_alert(
    db: Session,
    org: Organization,
    product: Product,
    store_id: UUID,
    actor: User,
) -> None:
    total_qty = db.execute(
        select(func.coalesce(func.sum(Batch.current_qty), 0)).where(
            Batch.organization_id == org.id,
            Batch.product_id == product.id,
        )
    ).scalar_one()

    if int(total_qty or 0) <= product.min_stock_level:
        dedupe_key = f"low_stock:{product.id}"
        existing = db.execute(
            select(Alert).where(
                Alert.organization_id == org.id,
                Alert.active_dedupe_key == dedupe_key,
            )
        ).scalar_one_or_none()
        if existing is None:
            alert = Alert(
                organization_id=org.id,
                store_id=store_id,
                alert_type=AlertType.LOW_STOCK,
                severity=AlertSeverity.HIGH if int(total_qty) == 0 else AlertSeverity.MEDIUM,
                status=AlertStatus.OPEN,
                active_dedupe_key=dedupe_key,
                title=f"Low Stock Threshold Breached: {product.name} ({product.sku})",
                message=(
                    f"Organization on-hand total is {int(total_qty)} units, below minimum "
                    f"threshold of {product.min_stock_level} units."
                ),
                risk_score=40,
                triggered_rules=[
                    {
                        "rule": "Minimum stock threshold",
                        "points": 40,
                        "detail": f"On-hand {int(total_qty)} <= min level {product.min_stock_level}.",
                    }
                ],
                financial_exposure=Decimal("0.00"),
            )
            db.add(alert)
            db.flush()
            db.add(
                AlertHistory(
                    alert_id=alert.id,
                    actor_id=actor.id,
                    from_status="none",
                    to_status=AlertStatus.OPEN.value,
                    note="Low stock alert generated after outbound stock movement.",
                )
            )
            dispatch_alert_notification(db, org, alert)


def execute_stock_movement(
    db: Session,
    *,
    org: Organization,
    actor: User,
    batch_id: UUID,
    movement_type: MovementType,
    quantity: int,
    adjustment_direction: Optional[str] = None,
    reason_code: str = "",
    notes: str = "",
    reference_no: str = "",
    idempotency_key: Optional[str] = None,
    ip_address: str = "",
    bypass_approval_gate: bool = False,
) -> StockTransaction:
    clean_idem = idempotency_key.strip()[:80] if idempotency_key else None
    if clean_idem:
        dup_tx = db.execute(
            select(StockTransaction).where(
                StockTransaction.organization_id == org.id,
                StockTransaction.idempotency_key == clean_idem,
            )
        ).scalar_one_or_none()
        if dup_tx is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate stock movement prevented for this idempotency key.",
            )

    stmt = (
        select(Batch)
        .where(Batch.id == batch_id, Batch.organization_id == org.id)
        .with_for_update()
    )
    batch = db.execute(stmt).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory batch not found.")

    product = db.get(Product, batch.product_id)
    if not product or product.is_archived:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Product is archived or unavailable.")

    delta = _resolve_delta(movement_type, quantity, adjustment_direction)

    if delta < 0 and batch.quarantined and movement_type in (
        MovementType.STOCK_OUT,
        MovementType.SALES_DEDUCTION,
        MovementType.TRANSFER_OUT,
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Batch {batch.batch_number} is quarantined and blocked from outbound sale/dispatch.",
        )

    if (
        not bypass_approval_gate
        and actor.role == UserRole.INVENTORY_STAFF
        and movement_type == MovementType.MANUAL_ADJUSTMENT
        and delta < 0
    ):
        pct = (abs(delta) / max(1, batch.current_qty)) * 100.0
        if pct >= float(org.large_reduction_threshold_pct) or abs(delta) >= 25:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Large inventory reduction ({abs(delta)} units / {pct:.1f}%) requires "
                    f"Manager approval. Submit an approval request instead."
                ),
            )

    qty_before = batch.current_qty
    qty_after = qty_before + delta
    if qty_after < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Insufficient stock on batch {batch.batch_number}: available {qty_before}, "
                f"attempted reduction {abs(delta)}."
            ),
        )

    now = utc_now()
    risk_score, risk_level, triggered_rules = score_transaction_risk(
        db,
        org=org,
        actor_id=actor.id,
        batch=batch,
        movement_type=movement_type,
        quantity_before=qty_before,
        quantity_delta=delta,
        reason_code=reason_code,
        notes=notes,
        now_utc=now,
    )

    batch.current_qty = qty_after

    tx = StockTransaction(
        organization_id=org.id,
        store_id=batch.store_id,
        product_id=batch.product_id,
        batch_id=batch.id,
        performed_by_id=actor.id,
        movement_type=movement_type,
        quantity_delta=delta,
        quantity_before=qty_before,
        quantity_after=qty_after,
        unit_cost_snapshot=batch.purchase_price,
        reason_code=reason_code.strip(),
        notes=notes.strip(),
        reference_no=reference_no.strip() or f"MOV-{str(uuid4())[:8].upper()}",
        idempotency_key=clean_idem,
        risk_score=risk_score,
        risk_level=risk_level,
        triggered_rules=triggered_rules,
        created_at=now,
    )
    db.add(tx)
    db.flush()

    if risk_score >= 51:
        exposure = (Decimal(abs(delta)) * batch.purchase_price).quantize(Decimal("0.01"))
        log_security_event(
            "stock.suspicious_movement",
            severity="HIGH" if risk_score >= 76 else "MEDIUM",
            ip_address=ip_address,
            user_id=str(actor.id),
            org_id=str(org.id),
            detail=f"Suspicious stock mutation scored {risk_score}% on batch {batch.batch_number}.",
            metadata={"batch_id": str(batch.id), "delta": delta, "risk_score": risk_score},
        )
        alert = Alert(
            organization_id=org.id,
            store_id=batch.store_id,
            batch_id=batch.id,
            transaction_id=tx.id,
            alert_type=AlertType.SUSPICIOUS_ADJUSTMENT,
            severity=AlertSeverity.CRITICAL if risk_score >= 76 else AlertSeverity.HIGH,
            status=AlertStatus.OPEN,
            title=f"Suspicious Stock Mutation ({risk_score}% Risk): {product.name}",
            message=(
                f"{actor.email} recorded {movement_type.value} ({delta:+d} units) on "
                f"batch {batch.batch_number}. Financial exposure ${exposure:.2f}."
            ),
            risk_score=risk_score,
            triggered_rules=triggered_rules,
            financial_exposure=exposure,
            created_at=now,
        )
        db.add(alert)
        db.flush()
        db.add(
            AlertHistory(
                alert_id=alert.id,
                actor_id=actor.id,
                from_status="none",
                to_status=AlertStatus.OPEN.value,
                note="Triggered automatically by StockShield anomaly risk engine.",
            )
        )
        dispatch_alert_notification(db, org, alert)

    if delta < 0:
        _check_low_stock_alert(db, org, product, batch.store_id, actor)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=actor,
        action=f"stock.movement.{movement_type.value}",
        entity_type="batch",
        entity_id=batch.id,
        details={
            "batch_number": batch.batch_number,
            "delta": delta,
            "before": qty_before,
            "after": qty_after,
            "risk_score": risk_score,
        },
        ip_address=ip_address,
    )
    return tx


def execute_store_transfer(
    db: Session,
    *,
    org: Organization,
    actor: User,
    source_batch_id: UUID,
    destination_store_id: UUID,
    quantity: int,
    notes: str = "",
    idempotency_key: Optional[str] = None,
    ip_address: str = "",
) -> tuple[StockTransaction, StockTransaction]:
    source_batch = db.execute(
        select(Batch)
        .where(Batch.id == source_batch_id, Batch.organization_id == org.id)
        .with_for_update()
    ).scalar_one_or_none()
    if not source_batch:
        raise HTTPException(status_code=404, detail="Source batch not found.")

    dest_store = db.execute(
        select(Store).where(Store.id == destination_store_id, Store.organization_id == org.id)
    ).scalar_one_or_none()
    if not dest_store:
        raise HTTPException(status_code=404, detail="Destination store not found.")
    if dest_store.id == source_batch.store_id:
        raise HTTPException(status_code=400, detail="Source and destination stores must differ.")

    if source_batch.quarantined:
        raise HTTPException(status_code=409, detail="Cannot transfer a quarantined batch.")
    if source_batch.current_qty < quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient source quantity ({source_batch.current_qty} available).",
        )

    ref = f"XFER-{str(uuid4())[:8].upper()}"
    out_idem = f"{idempotency_key[:72]}:out" if idempotency_key else None
    in_idem = f"{idempotency_key[:72]}:in" if idempotency_key else None

    out_tx = execute_stock_movement(
        db,
        org=org,
        actor=actor,
        batch_id=source_batch.id,
        movement_type=MovementType.TRANSFER_OUT,
        quantity=quantity,
        reason_code="inter_store_transfer",
        notes=notes or f"Transfer out to {dest_store.code}",
        reference_no=ref,
        idempotency_key=out_idem,
        ip_address=ip_address,
    )

    dest_batch = db.execute(
        select(Batch)
        .where(
            Batch.store_id == dest_store.id,
            Batch.product_id == source_batch.product_id,
            Batch.batch_number == source_batch.batch_number,
        )
        .with_for_update()
    ).scalar_one_or_none()

    if dest_batch is None:
        dest_batch = Batch(
            organization_id=org.id,
            store_id=dest_store.id,
            product_id=source_batch.product_id,
            supplier_id=source_batch.supplier_id,
            batch_number=source_batch.batch_number,
            aisle_bin=source_batch.aisle_bin,
            manufacturing_date=source_batch.manufacturing_date,
            expiry_date=source_batch.expiry_date,
            purchase_price=source_batch.purchase_price,
            selling_price=source_batch.selling_price,
            initial_qty=0,
            current_qty=0,
            expiry_status=source_batch.expiry_status,
            quarantined=False,
        )
        db.add(dest_batch)
        db.flush()

    in_tx = execute_stock_movement(
        db,
        org=org,
        actor=actor,
        batch_id=dest_batch.id,
        movement_type=MovementType.TRANSFER_IN,
        quantity=quantity,
        reason_code="inter_store_transfer",
        notes=notes or f"Transfer received from store {source_batch.store_id}",
        reference_no=ref,
        idempotency_key=in_idem,
        ip_address=ip_address,
    )
    return out_tx, in_tx


def request_adjustment_approval(
    db: Session,
    *,
    org: Organization,
    actor: User,
    batch_id: UUID,
    requested_delta: int,
    reason_code: str,
    notes: str,
    ip_address: str = "",
) -> Approval:
    batch = db.execute(
        select(Batch).where(Batch.id == batch_id, Batch.organization_id == org.id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")

    if batch.current_qty + requested_delta < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Requested delta ({requested_delta}) exceeds current stock ({batch.current_qty}).",
        )

    now = utc_now()
    risk_score, _, triggered_rules = score_transaction_risk(
        db,
        org=org,
        actor_id=actor.id,
        batch=batch,
        movement_type=MovementType.MANUAL_ADJUSTMENT,
        quantity_before=batch.current_qty,
        quantity_delta=requested_delta,
        reason_code=reason_code,
        notes=notes,
        now_utc=now,
    )

    apr = Approval(
        organization_id=org.id,
        store_id=batch.store_id,
        batch_id=batch.id,
        requested_by_id=actor.id,
        requested_delta=requested_delta,
        reason_code=reason_code.strip(),
        notes=notes.strip(),
        status=ApprovalStatus.PENDING,
        risk_score=risk_score,
        triggered_rules=triggered_rules,
        created_at=now,
    )
    db.add(apr)
    db.flush()

    product = db.get(Product, batch.product_id)
    exposure = (Decimal(abs(requested_delta)) * batch.purchase_price).quantize(Decimal("0.01"))
    alert = Alert(
        organization_id=org.id,
        store_id=batch.store_id,
        batch_id=batch.id,
        alert_type=AlertType.PENDING_APPROVAL,
        severity=AlertSeverity.HIGH,
        status=AlertStatus.OPEN,
        active_dedupe_key=f"approval:{apr.id}",
        title=f"Manager Approval Required: {product.name if product else batch.batch_number}",
        message=(
            f"{actor.email} requested a {requested_delta:+d} unit adjustment on {batch.batch_number} "
            f"(reason: {reason_code}, exposure ${exposure:.2f})."
        ),
        risk_score=risk_score,
        triggered_rules=triggered_rules,
        financial_exposure=exposure,
    )
    db.add(alert)
    db.flush()
    db.add(
        AlertHistory(
            alert_id=alert.id,
            actor_id=actor.id,
            from_status="none",
            to_status=AlertStatus.OPEN.value,
            note="Created pending approval alert.",
        )
    )
    dispatch_alert_notification(db, org, alert)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=actor,
        action="approval.requested",
        entity_type="approval",
        entity_id=apr.id,
        details={"batch_number": batch.batch_number, "requested_delta": requested_delta, "risk_score": risk_score},
        ip_address=ip_address,
    )
    return apr


def review_approval(
    db: Session,
    *,
    org: Organization,
    reviewer: User,
    approval_id: UUID,
    decision: str,
    rejection_reason: str = "",
    ip_address: str = "",
) -> Approval:
    apr = db.execute(
        select(Approval)
        .where(Approval.id == approval_id, Approval.organization_id == org.id)
        .with_for_update()
    ).scalar_one_or_none()
    if not apr:
        raise HTTPException(status_code=404, detail="Approval request not found.")
    if apr.status != ApprovalStatus.PENDING:
        raise HTTPException(status_code=409, detail=f"Approval is already {apr.status.value}.")
    if apr.requested_by_id is not None and apr.requested_by_id == reviewer.id:
        log_security_event(
            "approval.self_review_blocked",
            severity="HIGH",
            ip_address=ip_address,
            user_id=str(reviewer.id),
            org_id=str(org.id),
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self-approval attempt blocked by separation-of-duties policy.",
            metadata={"approval_id": str(apr.id)},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Separation of duties violation: you cannot review your own adjustment request.",
        )

    now = utc_now()
    apr.reviewed_by_id = reviewer.id
    apr.reviewed_at = now

    linked_alert = db.execute(
        select(Alert).where(
            Alert.organization_id == org.id,
            Alert.active_dedupe_key == f"approval:{apr.id}",
        )
    ).scalar_one_or_none()

    if decision == "approved":
        apr.status = ApprovalStatus.APPROVED
        direction = "increase" if apr.requested_delta > 0 else "decrease"
        execute_stock_movement(
            db,
            org=org,
            actor=reviewer,
            batch_id=apr.batch_id,
            movement_type=MovementType.MANUAL_ADJUSTMENT,
            quantity=abs(apr.requested_delta),
            adjustment_direction=direction,
            reason_code=apr.reason_code,
            notes=f"Approved request from {apr.id}: {apr.notes}",
            reference_no=f"APR-{str(apr.id)[:8].upper()}",
            ip_address=ip_address,
            bypass_approval_gate=True,
        )
        if linked_alert:
            linked_alert.status = AlertStatus.RESOLVED
            linked_alert.resolved_at = now
            linked_alert.active_dedupe_key = None
            linked_alert.is_read = True
            db.add(
                AlertHistory(
                    alert_id=linked_alert.id,
                    actor_id=reviewer.id,
                    from_status=AlertStatus.OPEN.value,
                    to_status=AlertStatus.RESOLVED.value,
                    note=f"Adjustment approved by {reviewer.email}.",
                )
            )
    else:
        apr.status = ApprovalStatus.REJECTED
        apr.rejection_reason = rejection_reason.strip() or "Rejected by reviewer."
        if linked_alert:
            linked_alert.status = AlertStatus.RESOLVED
            linked_alert.resolved_at = now
            linked_alert.active_dedupe_key = None
            linked_alert.is_read = True
            db.add(
                AlertHistory(
                    alert_id=linked_alert.id,
                    actor_id=reviewer.id,
                    from_status=AlertStatus.OPEN.value,
                    to_status=AlertStatus.RESOLVED.value,
                    note=f"Rejected by {reviewer.email}: {apr.rejection_reason}",
                )
            )

    record_audit_log(
        db,
        organization_id=org.id,
        actor=reviewer,
        action=f"approval.{decision}",
        entity_type="approval",
        entity_id=apr.id,
        details={"decision": decision, "rejection_reason": apr.rejection_reason},
        ip_address=ip_address,
    )
    return apr
