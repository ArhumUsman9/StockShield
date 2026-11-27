import enum
from typing import Callable

from fastapi import Depends, HTTPException, Request, status

from app.middleware.auth import get_client_ip, get_current_user
from app.models.entities import User, UserRole
from app.utils.security import log_security_event


class Permission(str, enum.Enum):
    DASHBOARD_READ = "dashboard:read"
    STORE_READ = "store:read"
    STORE_WRITE = "store:write"
    CATALOG_READ = "catalog:read"
    CATALOG_WRITE = "catalog:write"
    CATALOG_ARCHIVE = "catalog:archive"
    BATCH_READ = "batch:read"
    BATCH_WRITE = "batch:write"
    MOVEMENT_READ = "movement:read"
    MOVEMENT_WRITE = "movement:write"
    STOCK_COUNT_READ = "stock_count:read"
    STOCK_COUNT_WRITE = "stock_count:write"
    ALERT_READ = "alert:read"
    ALERT_TRIAGE = "alert:triage"
    ALERT_RESOLVE = "alert:resolve"
    APPROVAL_READ = "approval:read"
    APPROVAL_REQUEST = "approval:request"
    APPROVAL_REVIEW = "approval:review"
    REPORT_EXPORT = "report:export"
    AUDIT_READ = "audit:read"
    SETTINGS_READ = "settings:read"
    SETTINGS_WRITE = "settings:write"
    USER_READ = "user:read"
    USER_MANAGE = "user:manage"


ROLE_PERMISSIONS: dict[UserRole, frozenset[Permission]] = {
    UserRole.SUPER_ADMIN: frozenset(Permission),
    UserRole.MANAGER: frozenset(Permission),
    UserRole.INVENTORY_STAFF: frozenset(
        {
            Permission.DASHBOARD_READ,
            Permission.STORE_READ,
            Permission.CATALOG_READ,
            Permission.CATALOG_WRITE,
            Permission.BATCH_READ,
            Permission.BATCH_WRITE,
            Permission.MOVEMENT_READ,
            Permission.MOVEMENT_WRITE,
            Permission.STOCK_COUNT_READ,
            Permission.STOCK_COUNT_WRITE,
            Permission.ALERT_READ,
            Permission.ALERT_TRIAGE,
            Permission.APPROVAL_READ,
            Permission.APPROVAL_REQUEST,
            Permission.REPORT_EXPORT,
            Permission.SETTINGS_READ,
        }
    ),
    UserRole.AUDITOR: frozenset(
        {
            Permission.DASHBOARD_READ,
            Permission.STORE_READ,
            Permission.CATALOG_READ,
            Permission.BATCH_READ,
            Permission.MOVEMENT_READ,
            Permission.STOCK_COUNT_READ,
            Permission.ALERT_READ,
            Permission.ALERT_TRIAGE,
            Permission.ALERT_RESOLVE,
            Permission.APPROVAL_READ,
            Permission.REPORT_EXPORT,
            Permission.AUDIT_READ,
            Permission.SETTINGS_READ,
            Permission.USER_READ,
        }
    ),
    UserRole.GUEST: frozenset(
        {
            Permission.DASHBOARD_READ,
            Permission.STORE_READ,
            Permission.CATALOG_READ,
            Permission.BATCH_READ,
            Permission.MOVEMENT_READ,
            Permission.STOCK_COUNT_READ,
            Permission.ALERT_READ,
            Permission.APPROVAL_READ,
            Permission.SETTINGS_READ,
        }
    ),
}


def has_permission(user: User, permission: Permission) -> bool:
    return permission in ROLE_PERMISSIONS.get(user.role, frozenset())


def require_permission(permission: Permission) -> Callable:
    def _dependency(
        request: Request,
        current_user: User = Depends(get_current_user),
    ) -> User:
        if not has_permission(current_user, permission):
            log_security_event(
                "rbac.permission_denied",
                severity="HIGH",
                request_id=getattr(request.state, "request_id", ""),
                ip_address=get_client_ip(request),
                user_id=str(current_user.id),
                org_id=str(current_user.organization_id),
                path=request.url.path,
                method=request.method,
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role.value}' lacks permission '{permission.value}'.",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role.value}' is not authorized for this action.",
            )
        return current_user

    return _dependency
