from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.middleware.auth import get_client_ip, get_current_org
from app.middleware.rate_limit import rate_limit_user
from app.middleware.rbac import Permission, require_permission
from app.models.entities import Organization, Store, User, UserRole
from app.schemas.auth import UserCreateAdminRequest, UserResponse, UserUpdateAdminRequest
from app.schemas.inventory import StoreCreateRequest, StoreResponse
from app.services.audit_service import record_audit_log
from app.services.auth_service import hash_password, user_to_response_dict
from app.utils.security import log_security_event

router = APIRouter(tags=["Users & Stores"])


@router.get("/stores", response_model=List[StoreResponse])
def list_stores(
    org: Organization = Depends(get_current_org),
    _user: User = Depends(require_permission(Permission.STORE_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    db: Session = Depends(get_db),
):
    stmt = select(Store).where(Store.organization_id == org.id).order_by(Store.code.asc())
    return db.execute(stmt).scalars().all()


@router.post("/stores", response_model=StoreResponse, status_code=status.HTTP_201_CREATED)
def create_store(
    payload: StoreCreateRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.STORE_WRITE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    existing = db.execute(
        select(Store).where(Store.organization_id == org.id, Store.code == code)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Store code '{code}' already exists.",
        )

    store = Store(
        organization_id=org.id,
        code=code,
        name=payload.name.strip(),
        region=payload.region.strip(),
        address=payload.address.strip(),
    )
    db.add(store)
    db.flush()

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="store.created",
        entity_type="store",
        entity_id=store.id,
        details={"code": store.code, "name": store.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(store)
    return store


@router.get("/users", response_model=List[UserResponse])
def list_users(
    _current_user: User = Depends(require_permission(Permission.USER_READ)),
    _rl: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    users = db.execute(
        select(User)
        .where(User.organization_id == org.id)
        .order_by(User.created_at.asc())
    ).scalars().all()
    return [UserResponse(**user_to_response_dict(u, org)) for u in users]


@router.post("/users", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateAdminRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.USER_MANAGE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.MANAGER and payload.role == UserRole.SUPER_ADMIN:
        log_security_event(
            "rbac.privilege_escalation_blocked",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=get_client_ip(request),
            user_id=str(current_user.id),
            org_id=str(org.id),
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Manager attempted to provision a Super Admin user.",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Super Admins can provision another Super Admin.",
        )

    email = payload.email.strip().lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email address is already registered.",
        )

    if payload.store_id:
        store = db.execute(
            select(Store).where(Store.id == payload.store_id, Store.organization_id == org.id)
        ).scalar_one_or_none()
        if not store:
            raise HTTPException(status_code=404, detail="Assigned store not found.")

    user = User(
        organization_id=org.id,
        store_id=payload.store_id,
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
        token_version=1,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="user.created",
        entity_type="user",
        entity_id=user.id,
        details={"email": user.email, "role": user.role.value},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return UserResponse(**user_to_response_dict(user, org))


@router.patch("/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: UUID,
    payload: UserUpdateAdminRequest,
    request: Request,
    current_user: User = Depends(require_permission(Permission.USER_MANAGE)),
    _rl: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    target = db.execute(
        select(User).where(User.id == user_id, User.organization_id == org.id)
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    if target.id == current_user.id and payload.role is not None and payload.role != current_user.role:
        log_security_event(
            "rbac.self_role_change_blocked",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=get_client_ip(request),
            user_id=str(current_user.id),
            org_id=str(org.id),
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self role modification blocked.",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot modify your own role.",
        )

    if current_user.role == UserRole.MANAGER and (
        target.role == UserRole.SUPER_ADMIN or payload.role == UserRole.SUPER_ADMIN
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Managers cannot modify or assign Super Admin accounts.",
        )

    if target.id == current_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own account.",
        )

    revoke_tokens = False
    if payload.full_name is not None:
        target.full_name = payload.full_name.strip()
    if payload.role is not None and payload.role != target.role:
        target.role = payload.role
        revoke_tokens = True
    if payload.store_id is not None:
        store = db.execute(
            select(Store).where(Store.id == payload.store_id, Store.organization_id == org.id)
        ).scalar_one_or_none()
        if not store:
            raise HTTPException(status_code=404, detail="Store not found.")
        target.store_id = payload.store_id
    if payload.is_active is not None:
        if payload.is_active is False and target.is_active is True:
            revoke_tokens = True
        target.is_active = payload.is_active

    if revoke_tokens:
        target.token_version = int(target.token_version or 1) + 1

    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="user.updated",
        entity_type="user",
        entity_id=target.id,
        details={"role": target.role.value, "is_active": target.is_active},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(target)
    return UserResponse(**user_to_response_dict(target, org))
