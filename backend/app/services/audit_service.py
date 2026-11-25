from typing import Any, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.entities import AuditLog, User
from app.utils.time import utc_now


def record_audit_log(
    db: Session,
    *,
    organization_id: UUID,
    actor: Optional[User],
    action: str,
    entity_type: str,
    entity_id: UUID | str,
    details: Optional[dict[str, Any]] = None,
    ip_address: str = "",
) -> AuditLog:
    entry = AuditLog(
        organization_id=organization_id,
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else "system",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        details=details or {},
        ip_address=ip_address,
        created_at=utc_now(),
    )
    db.add(entry)
    return entry
