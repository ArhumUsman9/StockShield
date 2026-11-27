from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.entities import (
    AlertSeverity,
    AlertStatus,
    AlertType,
    ApprovalStatus,
    MovementType,
    StockCountStatus,
)
from app.utils.security import (
    IDEMPOTENCY_KEY_RE,
    REASON_CODE_RE,
    REFERENCE_NO_RE,
    normalize_text,
)

_MAX_QTY = 1_000_000


class _StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StockMovementCreateRequest(_StrictRequest):
    batch_id: UUID
    movement_type: MovementType
    quantity: int = Field(gt=0, le=_MAX_QTY)
    adjustment_direction: Optional[str] = Field(
        default=None,
        pattern="^(increase|decrease)$",
    )
    reason_code: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=1000)
    reference_no: str = Field(default="", max_length=80)
    idempotency_key: Optional[str] = Field(default=None, min_length=8, max_length=80)

    @field_validator("reason_code")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if cleaned and not REASON_CODE_RE.match(cleaned):
            raise ValueError("reason_code contains unsupported characters.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)

    @field_validator("reference_no")
    @classmethod
    def validate_ref(cls, v: str) -> str:
        cleaned = v.strip()
        if cleaned and not REFERENCE_NO_RE.match(cleaned):
            raise ValueError("reference_no contains unsupported characters.")
        return cleaned

    @field_validator("idempotency_key")
    @classmethod
    def validate_idempotency(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        if not IDEMPOTENCY_KEY_RE.match(v):
            raise ValueError("idempotency_key must be 8-80 safe characters.")
        return v


class StoreTransferRequest(_StrictRequest):
    source_batch_id: UUID
    destination_store_id: UUID
    quantity: int = Field(gt=0, le=_MAX_QTY)
    notes: str = Field(default="", max_length=500)
    idempotency_key: Optional[str] = Field(default=None, min_length=8, max_length=80)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)

    @field_validator("idempotency_key")
    @classmethod
    def validate_idempotency(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        if not IDEMPOTENCY_KEY_RE.match(v):
            raise ValueError("idempotency_key must be 8-80 safe characters.")
        return v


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


class StockCountCreateRequest(_StrictRequest):
    store_id: UUID
    notes: str = Field(default="", max_length=500)
    batch_ids: Optional[List[UUID]] = Field(default=None, max_length=500)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)


class StockCountItemSubmit(_StrictRequest):
    batch_id: UUID
    physical_qty: int = Field(ge=0, le=_MAX_QTY)


class StockCountSubmitRequest(_StrictRequest):
    items: List[StockCountItemSubmit] = Field(min_length=1, max_length=500)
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


class AlertUpdateRequest(_StrictRequest):
    status: Optional[AlertStatus] = None
    is_read: Optional[bool] = None
    assigned_to_id: Optional[UUID] = None
    note: str = Field(default="", max_length=500)

    @field_validator("note")
    @classmethod
    def clean_note(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)


class ApprovalCreateRequest(_StrictRequest):
    batch_id: UUID
    requested_delta: int = Field(ge=-_MAX_QTY, le=_MAX_QTY)
    reason_code: str = Field(min_length=2, max_length=80)
    notes: str = Field(default="", max_length=500)

    @field_validator("requested_delta")
    @classmethod
    def check_nonzero_delta(cls, v: int) -> int:
        if v == 0:
            raise ValueError("requested_delta must not be zero")
        return v

    @field_validator("reason_code")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if not REASON_CODE_RE.match(cleaned):
            raise ValueError("reason_code contains unsupported characters.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)


class ApprovalReviewRequest(_StrictRequest):
    decision: str = Field(pattern="^(approved|rejected)$")
    rejection_reason: str = Field(default="", max_length=500)

    @field_validator("rejection_reason")
    @classmethod
    def clean_rejection(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)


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
