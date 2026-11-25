from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Alert,
    AlertStatus,
    AlertType,
    MovementType,
    Organization,
    StockTransaction,
)


@dataclass
class TriggeredRule:
    rule: str
    points: int
    detail: str


@dataclass
class RiskAssessment:
    score: int
    level: str
    triggered_rules: List[dict]


def classify_risk_score(score: int) -> str:
    """
    Risk classification:
      0-20: Low
      21-50: Medium
      51-75: High
      76-100: Critical
    """
    if score <= 20:
        return "low"
    if score <= 50:
        return "medium"
    if score <= 75:
        return "high"
    return "critical"


def evaluate_transaction_risk(
    db: Session,
    org: Organization,
    batch_id: UUID,
    store_id: UUID,
    user_id: Optional[UUID],
    movement_type: MovementType,
    quantity_delta: int,
    quantity_before: int,
    reason_code: str,
    notes: str,
    occurred_at: datetime,
) -> RiskAssessment:
    """
    Explainable rule-based suspicious activity risk scoring engine.
    Scores are investigation indicators, not proof of theft or wrongdoing.
    """
    rules: List[TriggeredRule] = []

    # Only negative adjustments / outflows / damaged stock trigger reduction-risk rules
    is_reduction = quantity_delta < 0
    abs_delta = abs(quantity_delta)

    # Rule 1: Large stock reduction (+30)
    if is_reduction and quantity_before > 0:
        reduction_pct = (abs_delta / quantity_before) * 100
        if reduction_pct >= org.large_reduction_threshold_pct or abs_delta >= 25:
            rules.append(
                TriggeredRule(
                    rule="Large stock reduction",
                    points=30,
                    detail=(
                        f"Reduction of {abs_delta} units ({reduction_pct:.1f}% of {quantity_before} on-hand) "
                        f"meets/exceeds {org.large_reduction_threshold_pct}% threshold."
                    ),
                )
            )

    # Rule 2: Repeated stock adjustments (+20)
    if movement_type in (
        MovementType.MANUAL_ADJUSTMENT,
        MovementType.DAMAGED,
        MovementType.STOCK_OUT,
    ):
        window_start = occurred_at - timedelta(hours=24)
        recent_count = db.execute(
            select(func.count(StockTransaction.id)).where(
                StockTransaction.organization_id == org.id,
                StockTransaction.batch_id == batch_id,
                StockTransaction.movement_type.in_(
                    [MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED]
                ),
                StockTransaction.created_at >= window_start,
            )
        ).scalar_one()
        if int(recent_count or 0) >= 1:
            rules.append(
                TriggeredRule(
                    rule="Repeated stock adjustments",
                    points=20,
                    detail=f"{int(recent_count) + 1} adjustment/damage events recorded on this batch within 24 hours.",
                )
            )

    # Rule 3: Adjustment outside normal working hours (+10)
    utc_dt = (
        occurred_at.astimezone(timezone.utc)
        if occurred_at.tzinfo
        else occurred_at.replace(tzinfo=timezone.utc)
    )
    if (
        movement_type in (MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED, MovementType.STOCK_OUT)
        and (utc_dt.hour < org.workday_start_hour or utc_dt.hour >= org.workday_end_hour)
    ):
        rules.append(
            TriggeredRule(
                rule="Adjustment outside normal working hours",
                points=10,
                detail=(
                    f"Recorded at {utc_dt.strftime('%H:%M')} UTC, outside configured "
                    f"{org.workday_start_hour:02d}:00–{org.workday_end_hour:02d}:00 UTC window."
                ),
            )
        )

    # Rule 4: Missing adjustment reason (+20)
    if movement_type in (MovementType.MANUAL_ADJUSTMENT, MovementType.DAMAGED) and (
        not reason_code.strip() or not notes.strip()
    ):
        rules.append(
            TriggeredRule(
                rule="Missing adjustment reason",
                points=20,
                detail="Manual/damaged stock adjustment submitted without both reason code and audit explanation.",
            )
        )

    # Rule 5: Previous unresolved discrepancy (+20)
    unresolved_discrepancy = db.execute(
        select(func.count(Alert.id)).where(
            Alert.organization_id == org.id,
            Alert.store_id == store_id,
            Alert.alert_type.in_(
                [AlertType.STOCK_SHORTAGE, AlertType.SUSPICIOUS_ADJUSTMENT]
            ),
            Alert.status.in_([AlertStatus.OPEN, AlertStatus.READ, AlertStatus.IN_REVIEW]),
        )
    ).scalar_one()
    if is_reduction and int(unresolved_discrepancy or 0) > 0:
        rules.append(
            TriggeredRule(
                rule="Previous unresolved discrepancy",
                points=20,
                detail=f"Facility currently has {int(unresolved_discrepancy)} unresolved shortage/suspicious alert(s).",
            )
        )

    total_score = min(100, sum(r.points for r in rules))
    level = classify_risk_score(total_score)
    return RiskAssessment(
        score=total_score,
        level=level,
        triggered_rules=[
            {"rule": r.rule, "points": r.points, "detail": r.detail} for r in rules
        ],
    )
