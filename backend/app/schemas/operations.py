from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.entities import (
    AlertSeverity,
    AlertStatus,
    AlertType,
    ApprovalStatus,
    MovementType,
    StockCountStatus,
)


class StockMovementCreateRequest(BaseModel):
    batch_id: UUID
    movement_type: MovementType
    quantity: int = Field(gt=0)
    adjustment_direction: Optional[str] = Field(
        default=None,
        pattern="^(increase|decrease)$",
    )
    reason_code: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=1000)
    reference_no: str = Field(default="", max_length=80)


class StoreTransferRequest(BaseModel):
    source_batch_id: UUID
    destination_store_id: UUID
    quantity: int = Field(gt=0)
    notes: str = Field(default="", max_length=500)


class StockTransactionResponse(BaseModel):
    id: UUID
    store_id: UUID
    store_code: str
    product_id: UUID
    product_sku: str
    product_name: str
    batch_id: UUID
    batch_number: str
    performed_by_email: Optional[str] = None
    movement_type: MovementType
    quantity_delta: int
    quantity_before: int
    quantity_after: int
    unit_cost_snapshot: Decimal
    reason_code: str
    notes: str
    reference_no: str
    risk_score: int
    risk_level: str
    triggered_rules: List[dict[str, Any]]
    created_at: datetime


class StockCountCreateRequest(BaseModel):
    store_id: UUID
    notes: str = Field(default="", max_length=500)
    batch_ids: Optional[List[UUID]] = None


class StockCountItemSubmit(BaseModel):
    batch_id: UUID
    physical_qty: int = Field(ge=0)


class StockCountSubmitRequest(BaseModel):
    items: List[StockCountItemSubmit] = Field(min_length=1)
    complete_session: bool = True


class StockCountItemResponse(BaseModel):
    id: UUID
    batch_id: UUID
    product_sku: str
    product_name: str
    batch_number: str
    aisle_bin: str
    expected_qty: int
    physical_qty: Optional[int] = None
    variance_qty: Optional[int] = None
    financial_impact: Decimal
    discrepancy_type: str


class StockCountResponse(BaseModel):
    id: UUID
    store_id: UUID
    store_code: str
    store_name: str
    session_code: str
    cutoff_at: datetime
    status: StockCountStatus
    notes: str
    completed_at: Optional[datetime] = None
    created_at: datetime
    items: List[StockCountItemResponse] = []


class AlertHistoryResponse(BaseModel):
    id: UUID
    from_status: str
    to_status: str
    note: str
    actor_email: Optional[str] = None
    created_at: datetime


class AlertResponse(BaseModel):
    id: UUID
    store_id: Optional[UUID] = None
    store_code: Optional[str] = None
    batch_id: Optional[UUID] = None
    batch_number: Optional[str] = None
    product_sku: Optional[str] = None
    product_name: Optional[str] = None
    transaction_id: Optional[UUID] = None
    assigned_to_id: Optional[UUID] = None
    assigned_to_email: Optional[str] = None
    alert_type: AlertType
    severity: AlertSeverity
    status: AlertStatus
    title: str
    message: str
    risk_score: int
    triggered_rules: List[dict[str, Any]]
    financial_exposure: Decimal
    is_read: bool
    created_at: datetime
    resolved_at: Optional[datetime] = None
    history: List[AlertHistoryResponse] = []


class AlertUpdateRequest(BaseModel):
    status: Optional[AlertStatus] = None
    is_read: Optional[bool] = None
    assigned_to_id: Optional[UUID] = None
    note: str = Field(default="", max_length=500)


class ApprovalCreateRequest(BaseModel):
    batch_id: UUID
    requested_delta: int
    reason_code: str = Field(min_length=2, max_length=80)
    notes: str = Field(default="", max_length=500)

    @field_validator("requested_delta")
    @classmethod
    def check_nonzero_delta(cls, v: int) -> int:
        if v == 0:
            raise ValueError("requested_delta must not be zero")
        return v


class ApprovalReviewRequest(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    rejection_reason: str = Field(default="", max_length=500)


class ApprovalResponse(BaseModel):
    id: UUID
    store_id: UUID
    store_code: str
    batch_id: UUID
    batch_number: str
    product_sku: str
    product_name: str
    requested_by_email: Optional[str] = None
    reviewed_by_email: Optional[str] = None
    requested_delta: int
    reason_code: str
    notes: str
    status: ApprovalStatus
    rejection_reason: str
    risk_score: int
    triggered_rules: List[dict[str, Any]]
    created_at: datetime
    reviewed_at: Optional[datetime] = None


class AuditLogResponse(BaseModel):
    id: UUID
    actor_email: str
    action: str
    entity_type: str
    entity_id: str
    details: dict[str, Any]
    ip_address: str
    created_at: datetime


class DashboardSummaryResponse(BaseModel):
    total_products: int
    total_inventory_quantity: int
    total_inventory_value: Decimal
    expired_batches_count: int
    expired_inventory_value: Decimal
    expiring_soon_count: int
    expiring_soon_value: Decimal
    critical_expiry_count: int
    stock_shortages_count: int
    suspicious_adjustments_count: int
    open_alerts_count: int
    pending_approvals_count: int
    expiry_distribution: dict[str, dict[str, Any]]
    store_risk_matrix: List[dict[str, Any]]
    inventory_trends: List[dict[str, Any]]
    recent_movements: List[StockTransactionResponse]
    priority_alerts: List[AlertResponse]
