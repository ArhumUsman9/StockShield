from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Batch,
    MovementType,
    Organization,
    StockTransaction,
)


def evaluate_stock_variance(
    expected_qty: int,
    physical_qty: int,
    unit_cost: Decimal,
) -> tuple[int, str, Decimal]:
    variance = physical_qty - expected_qty
    if variance < 0:
        disc_type = "shortage"
    elif variance > 0:
        disc_type = "excess"
    else:
        disc_type = "match"
    impact = (Decimal(abs(variance)) * unit_cost).quantize(Decimal("0.01"))
    return variance, disc_type, impact


def compute_expected_qty_at_cutoff(
    db: Session,
    batch: Batch,
    cutoff_at: datetime,
) -> int:
    """Computes book stock at cutoff timestamp: current_qty minus deltas committed after cutoff."""
    post_cutoff_sum = db.execute(
        select(func.coalesce(func.sum(StockTransaction.quantity_delta), 0)).where(
            StockTransaction.batch_id == batch.id,
            StockTransaction.created_at > cutoff_at,
        )
    ).scalar_one()
    return max(0, int(batch.current_qty) - int(post_cutoff_sum or 0))


def score_transaction_risk(
    db: Session,
    *,
    org: Organization,
    actor_id: Optional[UUID],
    batch: Batch,
    movement_type: MovementType,
    quantity_before: int,
    quantity_delta: int,
    reason_code: str,
    notes: str,
    now_utc: datetime,
) -> tuple[int, str, list[dict[str, Any]]]:
    """
    Explainable multi-rule anomaly risk scorer (0-100).
    Creates a list of triggered rules with points & descriptions.
    """
    rules: list[dict[str, Any]] = []
    score = 0

    if movement_type in (MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED) and quantity_delta < 0:
        reduction_abs = abs(quantity_delta)
        pct = (reduction_abs / max(1, quantity_before)) * 100.0
        if pct >= float(org.large_reduction_threshold_pct) or reduction_abs >= 25:
            pts = 35
            score += pts
            rules.append({
                "rule": "Large negative adjustment",
                "points": pts,
                "detail": f"Reduced {reduction_abs} units ({pct:.1f}% of batch stock).",
            })

    if movement_type == MovementType.MANUAL_ADJUSTMENT and (
        not reason_code.strip() or (not notes.strip() and abs(quantity_delta) >= 5)
    ):
        pts = 15
        score += pts
        rules.append({
            "rule": "Missing adjustment justification",
            "points": pts,
            "detail": "Manual adjustment submitted without detailed reason/audit note.",
        })

    utc_hour = now_utc.astimezone(timezone.utc).hour
    if utc_hour < org.workday_start_hour or utc_hour >= org.workday_end_hour:
        if movement_type in (MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED, MovementType.STOCK_OUT):
            pts = 10
            score += pts
            rules.append({
                "rule": "Out-of-hours stock mutation",
                "points": pts,
                "detail": f"Committed at {utc_hour:02d}:00 UTC outside {org.workday_start_hour:02d}:00–{org.workday_end_hour:02d}:00 window.",
            })

    if actor_id is not None:
        cutoff_24h = now_utc - timedelta(hours=24)
        recent_adj_count = db.execute(
            select(func.count(StockTransaction.id)).where(
                StockTransaction.organization_id == org.id,
                StockTransaction.performed_by_id == actor_id,
                StockTransaction.movement_type == MovementType.MANUAL_ADJUSTMENT,
                StockTransaction.created_at >= cutoff_24h,
            )
        ).scalar_one()
        if int(recent_adj_count or 0) >= 3:
            pts = 20
            score += pts
            rules.append({
                "rule": "Repeated manual adjustments (24h)",
                "points": pts,
                "detail": f"Actor executed {int(recent_adj_count) + 1} manual adjustments within 24 hours.",
            })

    cutoff_7d = now_utc - timedelta(days=7)
    recent_neg_batch = db.execute(
        select(func.count(StockTransaction.id)).where(
            StockTransaction.batch_id == batch.id,
            StockTransaction.quantity_delta < 0,
            StockTransaction.movement_type.in_([MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED]),
            StockTransaction.created_at >= cutoff_7d,
        )
    ).scalar_one()
    if int(recent_neg_batch or 0) >= 2 and quantity_delta < 0:
        pts = 20
        score += pts
        rules.append({
            "rule": "Repeated batch write-offs (7d)",
            "points": pts,
            "detail": "Multiple negative adjustments/damages recorded on this batch within 7 days.",
        })

    bounded = min(100, score)
    if bounded >= 76:
        level = "critical"
    elif bounded >= 51:
        level = "high"
    elif bounded >= 26:
        level = "medium"
    else:
        level = "low"

    return bounded, level, rules
