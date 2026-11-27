from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import get_client_ip, get_current_org
from app.middleware.rate_limit import enforce_rate_limit, rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import Batch, Category, Organization, Product, Supplier, User
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.inventory import (
    CategoryCreateRequest,
    CategoryResponse,
    ProductCreateRequest,
    ProductResponse,
    ProductUpdateRequest,
    SupplierCreateRequest,
    SupplierResponse,
)
from app.services.audit_service import record_audit_log

router = APIRouter(tags=["Product Catalog, Categories & Suppliers"])


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _build_product_response(db: Session, org_id: UUID, product: Product) -> ProductResponse:
    cat = db.get(Category, product.category_id) if product.category_id else None
    sup = db.get(Supplier, product.supplier_id) if product.supplier_id else None
    on_hand = db.execute(
        select(func.coalesce(func.sum(Batch.current_qty), 0)).where(
            Batch.organization_id == org_id,
            Batch.product_id == product.id,
        )
    ).scalar_one()

    return ProductResponse(
        id=product.id,
        sku=product.sku,
        barcode=product.barcode,
        name=product.name,
        description=product.description,
        category_id=product.category_id,
        category_name=cat.name if cat else None,
        supplier_id=product.supplier_id,
        supplier_name=sup.name if sup else None,
        unit_cost=product.unit_cost,
        selling_price=product.selling_price,
        min_stock_level=product.min_stock_level,
        total_on_hand=int(on_hand or 0),
        is_archived=product.is_archived,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


@router.get("/categories", response_model=List[CategoryResponse])
def list_categories(
    _user: User = Depends(require_permission(Permission.CATALOG_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    return (
        db.execute(
            select(Category).where(Category.organization_id == org.id).order_by(Category.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.CATALOG_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    existing = db.execute(
        select(Category).where(Category.organization_id == org.id, Category.name == name)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail=f"Category '{name}' already exists.")

    cat = Category(organization_id=org.id, name=name, description=payload.description.strip())
    db.add(cat)
    db.flush()
    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="category.created",
        entity_type="category",
        entity_id=cat.id,
        details={"name": cat.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(cat)
    return cat


@router.get("/suppliers", response_model=List[SupplierResponse])
def list_suppliers(
    _user: User = Depends(require_permission(Permission.CATALOG_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    return (
        db.execute(
            select(Supplier).where(Supplier.organization_id == org.id).order_by(Supplier.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/suppliers", response_model=SupplierResponse, status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.CATALOG_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    existing = db.execute(
        select(Supplier).where(Supplier.organization_id == org.id, Supplier.name == name)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail=f"Supplier '{name}' already exists.")

    sup = Supplier(
        organization_id=org.id,
        name=name,
        contact_email=payload.contact_email.strip(),
        phone=payload.phone.strip(),
        lead_time_days=payload.lead_time_days,
    )
    db.add(sup)
    db.flush()
    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="supplier.created",
        entity_type="supplier",
        entity_id=sup.id,
        details={"name": sup.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(sup)
    return sup


@router.get("/products", response_model=PaginatedResponse[ProductResponse])
def list_products(
    request: Request,
    search: Optional[str] = Query(default=None, max_length=120),
    include_archived: bool = Query(default=False),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(require_permission(Permission.CATALOG_READ)),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        tier="search" if (search and search.strip()) else "read",
        subject=f"user:{current_user.id}",
    )
    stmt = select(Product).where(Product.organization_id == org.id)
    if not include_archived:
        stmt = stmt.where(Product.is_archived.is_(False))
    if search and search.strip():
        escaped = _escape_like(search.strip())
        term = f"%{escaped}%"
        stmt = stmt.where(
            or_(
                Product.sku.ilike(term, escape="\\"),
                Product.name.ilike(term, escape="\\"),
                Product.barcode.ilike(term, escape="\\"),
            )
        )

    total = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one()
    products = (
        db.execute(
            stmt.order_by(Product.sku.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .scalars()
        .all()
    )

    return PaginatedResponse(
        items=[_build_product_response(db, org.id, p) for p in products],
        total=int(total or 0),
        page=page,
        page_size=page_size,
    )


@router.post("/products", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.CATALOG_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    sku = payload.sku.strip().upper()
    dup = db.execute(
        select(Product).where(Product.organization_id == org.id, Product.sku == sku)
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail=f"SKU '{sku}' already exists.")

    if payload.category_id:
        cat = db.execute(
            select(Category).where(Category.id == payload.category_id, Category.organization_id == org.id)
        ).scalar_one_or_none()
        if not cat:
            raise HTTPException(status_code=404, detail="Category not found.")

    if payload.supplier_id:
        sup = db.execute(
            select(Supplier).where(Supplier.id == payload.supplier_id, Supplier.organization_id == org.id)
        ).scalar_one_or_none()
        if not sup:
            raise HTTPException(status_code=404, detail="Supplier not found.")

    product = Product(
        organization_id=org.id,
        category_id=payload.category_id,
        supplier_id=payload.supplier_id,
        sku=sku,
        barcode=payload.barcode.strip(),
        name=payload.name.strip(),
        description=payload.description.strip(),
        unit_cost=payload.unit_cost,
        selling_price=payload.selling_price,
        min_stock_level=payload.min_stock_level,
    )
    db.add(product)
    db.flush()
    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="product.created",
        entity_type="product",
        entity_id=product.id,
        details={"sku": product.sku, "name": product.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(product)
    return _build_product_response(db, org.id, product)


@router.patch("/products/{product_id}", response_model=ProductResponse)
def update_product(
    product_id: UUID,
    payload: ProductUpdateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.CATALOG_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    product = db.execute(
        select(Product).where(Product.id == product_id, Product.organization_id == org.id)
    ).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")

    if payload.category_id is not None:
        cat = db.execute(
            select(Category).where(Category.id == payload.category_id, Category.organization_id == org.id)
        ).scalar_one_or_none()
        if not cat:
            raise HTTPException(status_code=404, detail="Category not found.")

    if payload.supplier_id is not None:
        sup = db.execute(
            select(Supplier).where(Supplier.id == payload.supplier_id, Supplier.organization_id == org.id)
        ).scalar_one_or_none()
        if not sup:
            raise HTTPException(status_code=404, detail="Supplier not found.")

    for field in (
        "name",
        "barcode",
        "description",
        "category_id",
        "supplier_id",
        "unit_cost",
        "selling_price",
        "min_stock_level",
        "is_archived",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(product, field, val.strip() if isinstance(val, str) else val)

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="product.updated",
        entity_type="product",
        entity_id=product.id,
        details={"sku": product.sku, "is_archived": product.is_archived},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(product)
    return _build_product_response(db, org.id, product)


@router.delete("/products/{product_id}", response_model=MessageResponse)
def archive_product(
    product_id: UUID,
    request: Request,
    current_user: User = Depends(require_permission(Permission.CATALOG_ARCHIVE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    product = db.execute(
        select(Product).where(Product.id == product_id, Product.organization_id == org.id)
    ).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")

    product.is_archived = True
    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="product.archived",
        entity_type="product",
        entity_id=product.id,
        details={"sku": product.sku},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return MessageResponse(message=f"Product {product.sku} soft-archived.")
