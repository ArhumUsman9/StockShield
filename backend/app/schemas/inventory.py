from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.entities import ExpiryStatus


class StoreCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=24)
    name: str = Field(min_length=2, max_length=160)
    region: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=255)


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


class CategoryCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=255)


class CategoryResponse(BaseModel):
    id: UUID
    name: str
    description: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SupplierCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    contact_email: str = Field(default="", max_length=255)
    phone: str = Field(default="", max_length=40)
    lead_time_days: int = Field(default=7, ge=0, le=365)


class SupplierResponse(BaseModel):
    id: UUID
    name: str
    contact_email: str
    phone: str
    lead_time_days: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ProductCreateRequest(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    barcode: str = Field(default="", max_length=64)
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    category_id: Optional[UUID] = None
    supplier_id: Optional[UUID] = None
    unit_cost: Decimal = Field(ge=0)
    selling_price: Decimal = Field(ge=0)
    min_stock_level: int = Field(default=10, ge=0)


class ProductUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    barcode: Optional[str] = Field(default=None, max_length=64)
    description: Optional[str] = Field(default=None, max_length=2000)
    category_id: Optional[UUID] = None
    supplier_id: Optional[UUID] = None
    unit_cost: Optional[Decimal] = Field(default=None, ge=0)
    selling_price: Optional[Decimal] = Field(default=None, ge=0)
    min_stock_level: Optional[int] = Field(default=None, ge=0)
    is_archived: Optional[bool] = None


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


class BatchCreateRequest(BaseModel):
    product_id: UUID
    store_id: UUID
    supplier_id: Optional[UUID] = None
    batch_number: str = Field(min_length=2, max_length=80)
    aisle_bin: str = Field(default="GEN-A1", max_length=40)
    manufacturing_date: Optional[date] = None
    expiry_date: date
    purchase_price: Decimal = Field(ge=0)
    selling_price: Decimal = Field(ge=0)
    initial_qty: int = Field(ge=0)


class BatchActionRequest(BaseModel):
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


class OrganizationSettingsUpdateRequest(BaseModel):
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
