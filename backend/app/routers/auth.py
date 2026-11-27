import re
from datetime import timedelta, timezone
from math import ceil
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.config.settings import get_settings
from app.middleware.auth import get_client_ip, get_current_org, get_current_user
from app.middleware.rate_limit import enforce_auth_rate_limit, rate_limit_user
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
from app.utils.security import log_security_event
from app.utils.time import utc_now

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return (cleaned or "org")[:90] + "-" + str(uuid4())[:6]


def _as_utc(dt):
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


@router.get("/bootstrap-status", response_model=BootstrapStatusResponse)
def get_bootstrap_status(db: Session = Depends(get_db)):
    settings = get_settings()
    user_count = db.execute(select(func.count(User.id))).scalar_one()
    return BootstrapStatusResponse(
        needs_bootstrap=(int(user_count or 0) == 0),
        auth_mode=settings.auth_mode,
        cognito_enabled=bool(settings.cognito_user_pool_id),
        guest_preview_enabled=settings.enable_guest_preview,
    )


@router.post("/bootstrap", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def bootstrap_first_admin(
    payload: BootstrapRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request, db, tier="register")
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
        token_version=1,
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

    ip = get_client_ip(request)
    record_audit_log(
        db,
        organization_id=org.id,
        actor=admin,
        action="auth.bootstrap",
        entity_type="organization",
        entity_id=org.id,
        details={"sample_data_loaded": payload.load_sample_data},
        ip_address=ip,
    )
    db.commit()
    db.refresh(admin)

    log_security_event(
        "auth.bootstrap",
        severity="INFO",
        request_id=getattr(request.state, "request_id", ""),
        ip_address=ip,
        user_id=str(admin.id),
        org_id=str(org.id),
        status_code=201,
    )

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
    enforce_auth_rate_limit(request, db, tier="login")
    settings = get_settings()
    ip = get_client_ip(request)
    email = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    now = utc_now()

    if user and user.locked_until is not None and _as_utc(user.locked_until) > now:
        retry_after = max(1, int(ceil((_as_utc(user.locked_until) - now).total_seconds())))
        log_security_event(
            "auth.login_locked",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=ip,
            user_id=str(user.id),
            org_id=str(user.organization_id),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Login attempt against temporarily locked account.",
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Account temporarily locked due to repeated failed login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    if not user or not verify_password(payload.password, user.password_hash):
        if user:
            user.failed_login_attempts = int(user.failed_login_attempts or 0) + 1
            if user.failed_login_attempts >= settings.login_lockout_threshold:
                user.locked_until = now + timedelta(minutes=settings.login_lockout_minutes)
                log_security_event(
                    "auth.account_locked",
                    severity="HIGH",
                    request_id=getattr(request.state, "request_id", ""),
                    ip_address=ip,
                    user_id=str(user.id),
                    org_id=str(user.organization_id),
                    path=request.url.path,
                    method=request.method,
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Account locked after reaching failed login threshold.",
                )
            else:
                log_security_event(
                    "auth.login_failed",
                    severity="MEDIUM",
                    request_id=getattr(request.state, "request_id", ""),
                    ip_address=ip,
                    user_id=str(user.id),
                    org_id=str(user.organization_id),
                    path=request.url.path,
                    method=request.method,
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )
            db.commit()
        else:
            log_security_event(
                "auth.login_failed",
                severity="MEDIUM",
                request_id=getattr(request.state, "request_id", ""),
                ip_address=ip,
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        log_security_event(
            "auth.login_inactive",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=ip,
            user_id=str(user.id),
            org_id=str(user.organization_id),
            status_code=status.HTTP_403_FORBIDDEN,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact your Super Admin.",
        )

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    org = db.get(Organization, user.organization_id)
    record_audit_log(
        db,
        organization_id=user.organization_id,
        actor=user,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        ip_address=ip,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return AuthTokenResponse(
        access_token=token,
        user=UserResponse(**user_to_response_dict(user, org)),
    )


@router.post("/guest", response_model=AuthTokenResponse)
def login_guest_preview(
    request: Request,
    db: Session = Depends(get_db),
):
    """Issues a strictly read-only Guest session to inspect StockShield features."""
    settings = get_settings()
    if not settings.enable_guest_preview:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Guest preview mode is disabled in this environment.",
        )

    enforce_auth_rate_limit(request, db, tier="login")
    ip = get_client_ip(request)
    now = utc_now()

    user_count = db.execute(select(func.count(User.id))).scalar_one()
    if int(user_count or 0) == 0:
        org = Organization(
            name="StockShield Cold-Chain Logistics",
            slug=_slugify("StockShield Cold-Chain Logistics"),
        )
        db.add(org)
        db.flush()

        admin = User(
            organization_id=org.id,
            email="admin@stockshield.io",
            full_name="Sarah Mercer",
            password_hash=hash_password("StockShield#2026"),
            role=UserRole.SUPER_ADMIN,
            is_active=True,
            token_version=1,
        )
        db.add(admin)
        db.flush()
        seed_sample_workspace(db, org, admin)
        db.flush()

    guest_user = db.execute(
        select(User).where(User.role == UserRole.GUEST).order_by(User.created_at.asc())
    ).scalar_one_or_none()

    if guest_user is None:
        org = db.execute(select(Organization).order_by(Organization.created_at.asc())).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not initialized.")
        guest_email = f"guest+{str(org.id)[:8]}@stockshield.io"
        guest_user = db.execute(select(User).where(User.email == guest_email)).scalar_one_or_none()
        if guest_user is None:
            guest_user = User(
                organization_id=org.id,
                store_id=None,
                email=guest_email,
                full_name="Guest Viewer",
                password_hash=hash_password("StockShield#2026"),
                role=UserRole.GUEST,
                is_active=True,
                token_version=1,
            )
            db.add(guest_user)
            db.flush()

    if not guest_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Guest preview account is currently disabled.",
        )

    guest_user.last_login_at = now
    org = db.get(Organization, guest_user.organization_id)
    record_audit_log(
        db,
        organization_id=guest_user.organization_id,
        actor=guest_user,
        action="auth.guest_preview",
        entity_type="user",
        entity_id=guest_user.id,
        ip_address=ip,
    )
    db.commit()
    db.refresh(guest_user)

    log_security_event(
        "auth.guest_preview",
        severity="INFO",
        request_id=getattr(request.state, "request_id", ""),
        ip_address=ip,
        user_id=str(guest_user.id),
        org_id=str(guest_user.organization_id),
        status_code=200,
    )

    return AuthTokenResponse(
        access_token=create_access_token(guest_user),
        user=UserResponse(**user_to_response_dict(guest_user, org)),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ip = get_client_ip(request)
    current_user.token_version = int(current_user.token_version or 1) + 1
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        actor=current_user,
        action="auth.logout",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=ip,
    )
    db.commit()
    log_security_event(
        "auth.logout",
        severity="INFO",
        request_id=getattr(request.state, "request_id", ""),
        ip_address=ip,
        user_id=str(current_user.id),
        org_id=str(current_user.organization_id),
        status_code=200,
    )
    return MessageResponse(message="Signed out and active tokens revoked.")


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_organization(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(request, db, tier="register")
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
        token_version=1,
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
    enforce_auth_rate_limit(request, db, tier="password_reset")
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
    enforce_auth_rate_limit(request, db, tier="password_reset")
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
    current_user: User = Depends(rate_limit_user("read")),
    org: Organization = Depends(get_current_org),
):
    return UserResponse(**user_to_response_dict(current_user, org))


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    current_user: User = Depends(rate_limit_user("mutation")),
    org: Organization = Depends(get_current_org),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.GUEST:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Guest preview accounts have read-only access.",
        )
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
    current_user: User = Depends(rate_limit_user("mutation")),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.GUEST:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Guest preview accounts have read-only access.",
        )
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    current_user.token_version = int(current_user.token_version or 1) + 1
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
