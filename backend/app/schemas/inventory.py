import re
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.entities import ExpiryStatus
from app.utils.security import (
    AISLE_BIN_RE,
    BARCODE_RE,
    BATCH_NUM_RE,
    SKU_RE,
    STORE_CODE_RE,
    normalize_text,
)

_MAX_MONEY = Decimal("10000000.00")
_MAX_QTY = 1_000_000
_MIN_DATE = date(2000, 1, 1)
_MAX_DATE = date(2100, 12, 31)
_SIMPLE_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class _StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StoreCreateRequest(_StrictRequest):
    code: str = Field(min_length=2, max_length=24)
    name: str = Field(min_length=2, max_length=160)
    region: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=255)

    @field_validator("code")
    @classmethod
    def validate_code(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not STORE_CODE_RE.match(cleaned):
            raise ValueError("Store code must be 2-24 alphanumeric characters, hyphens, or underscores.")
        return cleaned

    @field_validator("name", "region", "address")
    @classmethod
    def clean_text(cls, v: str) -> str:
        return normalize_text(v)


class StoreResponse(BaseModel):
    id: UUID
    organization_id: UUID
    code: str
    name: str
    region: str
    address: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class CategoryCreateRequest(_StrictRequest):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=255)

    @field_validator("name", "description")
    @classmethod
    def clean_text(cls, v: str) -> str:
        return normalize_text(v)


class CategoryResponse(BaseModel):
    id: UUID
    name: str
    description: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SupplierCreateRequest(_StrictRequest):
    name: str = Field(min_length=2, max_length=160)
    contact_email: str = Field(default="", max_length=255)
    phone: str = Field(default="", max_length=40)
    lead_time_days: int = Field(default=7, ge=0, le=365)

    @field_validator("name", "phone")
    @classmethod
    def clean_text(cls, v: str) -> str:
        return normalize_text(v)

    @field_validator("contact_email")
    @classmethod
    def validate_optional_email(cls, v: str) -> str:
        cleaned = normalize_text(v).lower()
        if cleaned and not _SIMPLE_EMAIL_RE.match(cleaned):
            raise ValueError("Invalid supplier contact email format.")
        return cleaned


class SupplierResponse(BaseModel):
    id: UUID
    name: str
    contact_email: str
    phone: str
    lead_time_days: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ProductCreateRequest(_StrictRequest):
    sku: str = Field(min_length=2, max_length=64)
    barcode: str = Field(default="", max_length=64)
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    category_id: Optional[UUID] = None
    supplier_id: Optional[UUID] = None
    unit_cost: Decimal = Field(ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    min_stock_level: int = Field(default=10, ge=0, le=_MAX_QTY)

    @field_validator("sku")
    @classmethod
    def validate_sku(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not SKU_RE.match(cleaned):
            raise ValueError("SKU must be 2-64 chars (A-Z, 0-9, '.', '_', '-').")
        return cleaned

    @field_validator("barcode")
    @classmethod
    def validate_barcode(cls, v: str) -> str:
        cleaned = v.strip()
        if cleaned and not BARCODE_RE.match(cleaned):
            raise ValueError("Barcode must be 2-64 alphanumeric or '.', '_', '-' characters.")
        return cleaned

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = normalize_text(v)
        if len(cleaned) < 2:
            raise ValueError("Product name must contain at least 2 valid characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str) -> str:
        return normalize_text(v, allow_newlines=True)


class ProductUpdateRequest(_StrictRequest):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    barcode: Optional[str] = Field(default=None, max_length=64)
    description: Optional[str] = Field(default=None, max_length=2000)
    category_id: Optional[UUID] = None
    supplier_id: Optional[UUID] = None
    unit_cost: Optional[Decimal] = Field(default=None, ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    selling_price: Optional[Decimal] = Field(default=None, ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    min_stock_level: Optional[int] = Field(default=None, ge=0, le=_MAX_QTY)
    is_archived: Optional[bool] = None

    @field_validator("barcode")
    @classmethod
    def validate_barcode(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if cleaned and not BARCODE_RE.match(cleaned):
            raise ValueError("Barcode must be 2-64 alphanumeric or '.', '_', '-' characters.")
        return cleaned

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        return normalize_text(v) if v is not None else None

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: Optional[str]) -> Optional[str]:
        return normalize_text(v, allow_newlines=True) if v is not None else None


class ProductResponse(BaseModel):
    id: UUID
    sku: str
    barcode: str
    name: str
    description: str
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None
    supplier_id: Optional[UUID] = None
    supplier_name: Optional[str] = None
    unit_cost: Decimal
    selling_price: Decimal
    min_stock_level: int
    total_on_hand: int = 0
    is_archived: bool
    created_at: datetime
    updated_at: datetime


class BatchCreateRequest(_StrictRequest):
    product_id: UUID
    store_id: UUID
    supplier_id: Optional[UUID] = None
    batch_number: str = Field(min_length=2, max_length=80)
    aisle_bin: str = Field(default="GEN-A1", max_length=40)
    manufacturing_date: Optional[date] = None
    expiry_date: date
    purchase_price: Decimal = Field(ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(ge=0, le=_MAX_MONEY, max_digits=12, decimal_places=2)
    initial_qty: int = Field(ge=0, le=_MAX_QTY)

    @field_validator("batch_number")
    @classmethod
    def validate_batch_num(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not BATCH_NUM_RE.match(cleaned):
            raise ValueError("Batch number must be 2-80 chars (A-Z, 0-9, '.', '_', '-', '/').")
        return cleaned

    @field_validator("aisle_bin")
    @classmethod
    def validate_aisle_bin(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not AISLE_BIN_RE.match(cleaned):
            raise ValueError("Aisle/bin must be 1-40 alphanumeric or '.', '_', '-', '/' characters.")
        return cleaned

    @field_validator("expiry_date")
    @classmethod
    def validate_expiry_range(cls, v: date) -> date:
        if v < _MIN_DATE or v > _MAX_DATE:
            raise ValueError("expiry_date must be between 2000-01-01 and 2100-12-31.")
        return v

    @model_validator(mode="after")
    def check_mfg_before_expiry(self) -> "BatchCreateRequest":
        if self.manufacturing_date is not None:
            if self.manufacturing_date < _MIN_DATE or self.manufacturing_date > _MAX_DATE:
                raise ValueError("manufacturing_date is out of valid range.")
            if self.manufacturing_date > self.expiry_date:
                raise ValueError("manufacturing_date cannot be after expiry_date.")
        return self


class BatchActionRequest(_StrictRequest):
    action: str = Field(pattern="^(quarantine|unquarantine|markdown_30|schedule_transfer)$")


class BatchResponse(BaseModel):
    id: UUID
    product_id: UUID
    product_sku: str
    product_name: str
    category_name: Optional[str] = None
    store_id: UUID
    store_code: str
    store_name: str
    supplier_id: Optional[UUID] = None
    supplier_name: Optional[str] = None
    batch_number: str
    aisle_bin: str
    manufacturing_date: Optional[date] = None
    expiry_date: date
    days_remaining: int
    purchase_price: Decimal
    selling_price: Decimal
    initial_qty: int
    current_qty: int
    expiry_status: ExpiryStatus
    quarantined: bool
    markdown_pct: int
    transfer_scheduled: bool
    created_at: datetime
    updated_at: datetime


class OrganizationSettingsResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    safe_min_days: int
    upcoming_min_days: int
    warning_min_days: int
    critical_min_days: int
    workday_start_hour: int
    workday_end_hour: int
    large_reduction_threshold_pct: int
    notify_email_enabled: bool
    notify_sns_enabled: bool

    model_config = {"from_attributes": True}


class OrganizationSettingsUpdateRequest(_StrictRequest):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    safe_min_days: Optional[int] = Field(default=None, ge=30, le=365)
    upcoming_min_days: Optional[int] = Field(default=None, ge=15, le=180)
    warning_min_days: Optional[int] = Field(default=None, ge=7, le=90)
    critical_min_days: Optional[int] = Field(default=None, ge=1, le=30)
    workday_start_hour: Optional[int] = Field(default=None, ge=0, le=23)
    workday_end_hour: Optional[int] = Field(default=None, ge=1, le=23)
    large_reduction_threshold_pct: Optional[int] = Field(default=None, ge=5, le=90)
    notify_email_enabled: Optional[bool] = None
    notify_sns_enabled: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def clean_org_name(cls, v: Optional[str]) -> Optional[str]:
        return normalize_text(v) if v is not None else None
