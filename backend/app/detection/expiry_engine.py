from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Alert,
    AlertHistory,
    AlertSeverity,
    AlertStatus,
    AlertType,
    Batch,
    ExpiryStatus,
    Organization,
    Product,
)
from app.services.notification_service import dispatch_alert_notification
from app.utils.time import utc_now


@dataclass(frozen=True)
class ExpiryThresholds:
    safe_min_days: int = 91
    upcoming_min_days: int = 61
    warning_min_days: int = 31
    critical_min_days: int = 1


def classify_expiry_status(
    expiry_date: date,
    reference_date: date,
    thresholds: ExpiryThresholds = ExpiryThresholds(),
) -> tuple[ExpiryStatus, int]:
    days_remaining = (expiry_date - reference_date).days
    if days_remaining <= 0:
        return ExpiryStatus.EXPIRED, days_remaining
    if days_remaining >= thresholds.safe_min_days:
        return ExpiryStatus.SAFE, days_remaining
    if days_remaining >= thresholds.upcoming_min_days:
        return ExpiryStatus.UPCOMING, days_remaining
    if days_remaining >= thresholds.warning_min_days:
        return ExpiryStatus.WARNING, days_remaining
    return ExpiryStatus.CRITICAL, days_remaining


def run_expiry_scan_for_org(
    db: Session,
    org: Organization,
    reference_date: date,
) -> dict[str, Any]:
    thresholds = ExpiryThresholds(
        safe_min_days=org.safe_min_days,
        upcoming_min_days=org.upcoming_min_days,
        warning_min_days=org.warning_min_days,
        critical_min_days=org.critical_min_days,
    )

    batches = db.execute(
        select(Batch).where(Batch.organization_id == org.id)
    ).scalars().all()

    updated_count = 0
    new_alerts: list[Alert] = []
    expired_loss = Decimal("0.00")

    for batch in batches:
        new_status, days_left = classify_expiry_status(batch.expiry_date, reference_date, thresholds)
        if batch.expiry_status != new_status:
            batch.expiry_status = new_status
            updated_count += 1

        if new_status == ExpiryStatus.EXPIRED and batch.current_qty > 0:
            batch.quarantined = True
            expired_loss += Decimal(batch.current_qty) * batch.purchase_price

        if batch.current_qty <= 0:
            continue

        if new_status in (ExpiryStatus.EXPIRED, ExpiryStatus.CRITICAL, ExpiryStatus.WARNING):
            alert_type = AlertType.EXPIRED if new_status == ExpiryStatus.EXPIRED else AlertType.EXPIRING
            severity = (
                AlertSeverity.CRITICAL
                if new_status == ExpiryStatus.EXPIRED
                else AlertSeverity.HIGH
                if new_status == ExpiryStatus.CRITICAL
                else AlertSeverity.MEDIUM
            )
            dedupe_key = f"expiry:{batch.id}:{new_status.value}"
            existing = db.execute(
                select(Alert).where(
                    Alert.organization_id == org.id,
                    Alert.active_dedupe_key == dedupe_key,
                )
            ).scalar_one_or_none()

            if existing is None:
                product = db.get(Product, batch.product_id)
                exposure = (Decimal(batch.current_qty) * batch.purchase_price).quantize(Decimal("0.01"))
                title = (
                    f"Expired Batch Locked: {product.name if product else batch.batch_number}"
                    if new_status == ExpiryStatus.EXPIRED
                    else f"Expiring Batch ({days_left}d): {product.name if product else batch.batch_number}"
                )
                message = (
                    f"Batch {batch.batch_number} ({batch.current_qty} units, ${exposure:.2f} cost) "
                    f"is classified as {new_status.value} (expiry {batch.expiry_date.isoformat()})."
                )
                alert = Alert(
                    organization_id=org.id,
                    store_id=batch.store_id,
                    batch_id=batch.id,
                    alert_type=alert_type,
                    severity=severity,
                    status=AlertStatus.OPEN,
                    active_dedupe_key=dedupe_key,
                    title=title,
                    message=message,
                    risk_score=90 if new_status == ExpiryStatus.EXPIRED else 70 if new_status == ExpiryStatus.CRITICAL else 45,
                    triggered_rules=[
                        {
                            "rule": "Shelf-life threshold",
                            "points": 90 if new_status == ExpiryStatus.EXPIRED else 70 if new_status == ExpiryStatus.CRITICAL else 45,
                            "detail": f"{days_left} day(s) remaining relative to {reference_date.isoformat()}.",
                        }
                    ],
                    financial_exposure=exposure,
                    created_at=utc_now(),
                )
                db.add(alert)
                db.flush()
                db.add(
                    AlertHistory(
                        alert_id=alert.id,
                        from_status="none",
                        to_status=AlertStatus.OPEN.value,
                        note=f"Automated expiry classification ({new_status.value}).",
                    )
                )
                dispatch_alert_notification(db, org, alert)
                new_alerts.append(alert)

    return {
        "updated_batches": updated_count,
        "new_alerts_count": len(new_alerts),
        "new_alerts": new_alerts,
        "estimated_expired_loss": float(expired_loss.quantize(Decimal("0.01"))),
    }
