import ipaddress
from typing import Callable
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.config.settings import get_settings
from app.models.entities import Organization, User, UserRole
from app.services.auth_service import decode_and_resolve_user
from app.utils.security import log_security_event

bearer_scheme = HTTPBearer(auto_error=False)


def _is_valid_ip(candidate: str) -> bool:
    try:
        ipaddress.ip_address(candidate)
        return True
    except ValueError:
        return False


def get_client_ip(request: Request) -> str:
    """Extracts client IP safely without blindly trusting spoofable X-Forwarded-For headers."""
    aws_event = request.scope.get("aws.event")
    if isinstance(aws_event, dict):
        http_ctx = aws_event.get("requestContext", {}).get("http", {})
        source_ip = str(http_ctx.get("sourceIp") or "").strip()
        if source_ip and _is_valid_ip(source_ip):
            return source_ip

    settings = get_settings()
    if settings.trusted_proxy_count > 0:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            ips = [part.strip() for part in forwarded.split(",") if part.strip()]
            valid_ips = [ip for ip in ips if _is_valid_ip(ip)]
            if valid_ips:
                idx = max(0, len(valid_ips) - settings.trusted_proxy_count)
                return valid_ips[idx]

    return request.client.host if request.client else "unknown"


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        log_security_event(
            "auth.missing_token",
            severity="MEDIUM",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=get_client_ip(request),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = decode_and_resolve_user(db, credentials.credentials)
    if not user:
        log_security_event(
            "auth.invalid_token",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=get_client_ip(request),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        log_security_event(
            "auth.inactive_user",
            severity="HIGH",
            request_id=getattr(request.state, "request_id", ""),
            ip_address=get_client_ip(request),
            user_id=str(user.id),
            org_id=str(user.organization_id),
            path=request.url.path,
            method=request.method,
            status_code=status.HTTP_403_FORBIDDEN,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )
    request.state.user_id = str(user.id)
    request.state.org_id = str(user.organization_id)
    return user


def get_current_org(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Organization:
    org = db.get(Organization, current_user.organization_id)
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")
    return org


def require_roles(*allowed_roles: UserRole) -> Callable:
    def _dependency(
        request: Request,
        current_user: User = Depends(get_current_user),
    ) -> User:
        if current_user.role not in allowed_roles:
            log_security_event(
                "rbac.role_denied",
                severity="HIGH",
                request_id=getattr(request.state, "request_id", ""),
                ip_address=get_client_ip(request),
                user_id=str(current_user.id),
                org_id=str(current_user.organization_id),
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role.value}' is not authorized.",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role.value}' is not authorized for this action.",
            )
        return current_user

    return _dependency


def enforce_store_access(current_user: User, store_id: UUID | None) -> None:
    """Enforces store-scoped isolation for Inventory Staff assigned to a specific facility."""
    if current_user.role in (UserRole.SUPER_ADMIN, UserRole.MANAGER, UserRole.AUDITOR, UserRole.GUEST):
        return
    if current_user.store_id is not None and store_id is not None and current_user.store_id != store_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is scoped to a different store facility.",
        )
