import re
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.config.settings import get_settings
from app.middleware.auth import get_client_ip, get_current_org, get_current_user
from app.middleware.rate_limit import enforce_auth_rate_limit
from app.models.entities import Organization, Store, User, UserRole
from app.schemas.auth import (
    AuthTokenResponse,
    BootstrapRequest,
    BootstrapStatusResponse,
    ChangePasswordRequest,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserResponse,
)
from app.schemas.common import MessageResponse
from app.services.audit_service import record_audit_log
from app.services.auth_service import (
    create_access_token,
    generate_password_reset,
    hash_password,
    user_to_response_dict,
    verify_and_consume_password_reset,
    verify_password,
)
from app.services.seed_service import seed_sample_workspace
from app.utils.time import utc_now

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return (cleaned or "org")[:90] + "-" + str(uuid4())[:6]


@router.get("/bootstrap-status", response_model=BootstrapStatusResponse)
def get_bootstrap_status(db: Session = Depends(get_db)):
    settings = get_settings()
    user_count = db.execute(select(func.count(User.id))).scalar_one()
    return BootstrapStatusResponse(
        needs_bootstrap=(int(user_count or 0) == 0),
        auth_mode=settings.auth_mode,
        cognito_enabled=bool(settings.cognito_user_pool_id),
    )


@router.post("/bootstrap", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def bootstrap_first_admin(
    payload: BootstrapRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request)
    existing_users = db.execute(select(func.count(User.id))).scalar_one()
    if int(existing_users or 0) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace already initialized. Please sign in.",
        )

    org = Organization(
        name=payload.organization_name.strip(),
        slug=_slugify(payload.organization_name),
    )
    db.add(org)
    db.flush()

    admin = User(
        organization_id=org.id,
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.SUPER_ADMIN,
        is_active=True,
        last_login_at=utc_now(),
    )
    db.add(admin)
    db.flush()

    if payload.load_sample_data:
        seed_sample_workspace(db, org, admin)
    else:
        default_store = Store(
            organization_id=org.id,
            code="ST-01",
            name="Primary Warehouse",
            region="North America",
        )
        db.add(default_store)
        db.flush()

    record_audit_log(
        db,
        organization_id=org.id,
        actor=admin,
        action="auth.bootstrap",
        entity_type="organization",
        entity_id=org.id,
        details={"sample_data_loaded": payload.load_sample_data},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(admin)

    token = create_access_token(admin)
    return AuthTokenResponse(
        access_token=token,
        user=UserResponse(**user_to_response_dict(admin, org)),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request)
    email = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact your Super Admin.",
        )

    user.last_login_at = utc_now()
    org = db.get(Organization, user.organization_id)
    record_audit_log(
        db,
        organization_id=user.organization_id,
        actor=user,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return AuthTokenResponse(
        access_token=token,
        user=UserResponse(**user_to_response_dict(user, org)),
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_organization(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request)
    email = payload.email.strip().lower()
    existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    org = Organization(
        name=payload.organization_name.strip(),
        slug=_slugify(payload.organization_name),
    )
    db.add(org)
    db.flush()

    admin = User(
        organization_id=org.id,
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.SUPER_ADMIN,
        is_active=True,
        last_login_at=utc_now(),
    )
    db.add(admin)
    db.flush()

    if payload.load_sample_data:
        seed_sample_workspace(db, org, admin)
    else:
        db.add(
            Store(
                organization_id=org.id,
                code="ST-01",
                name="Primary Warehouse",
                region="North America",
            )
        )
        db.flush()

    record_audit_log(
        db,
        organization_id=org.id,
        actor=admin,
        action="auth.register",
        entity_type="user",
        entity_id=admin.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(admin)

    return AuthTokenResponse(
        access_token=create_access_token(admin),
        user=UserResponse(**user_to_response_dict(admin, org)),
    )


@router.post("/password-reset/request")
def request_password_reset(
    payload: PasswordResetRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request)
    settings = get_settings()
    email = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    reset_token: str | None = None
    if user and user.is_active:
        reset_token = generate_password_reset(db, user)
        record_audit_log(
            db,
            organization_id=user.organization_id,
            actor=user,
            action="auth.password_reset_requested",
            entity_type="user",
            entity_id=user.id,
            ip_address=get_client_ip(request),
        )
        db.commit()

    response: dict = {
        "message": "If an active account matches that email, a password reset code has been issued.",
    }
    if reset_token and settings.environment != "production":
        response["dev_reset_token"] = reset_token
    return response


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_password_reset(
    payload: PasswordResetConfirm,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request)
    user = verify_and_consume_password_reset(
        db,
        email=payload.email,
        reset_token=payload.reset_token,
        new_password=payload.new_password,
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )
    record_audit_log(
        db,
        organization_id=user.organization_id,
        actor=user,
        action="auth.password_reset_confirmed",
        entity_type="user",
        entity_id=user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return MessageResponse(message="Password updated successfully. You may now sign in.")


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    org: Organization = Depends(get_current_org),
):
    return UserResponse(**user_to_response_dict(current_user, org))


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    current_user.full_name = payload.full_name.strip()
    current_user.notify_on_critical = payload.notify_on_critical
    record_audit_log(
        db,
        organization_id=org.id,
        actor=current_user,
        action="user.profile_updated",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(current_user)
    return UserResponse(**user_to_response_dict(current_user, org))


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        actor=current_user,
        action="user.password_changed",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return MessageResponse(message="Password changed successfully.")
