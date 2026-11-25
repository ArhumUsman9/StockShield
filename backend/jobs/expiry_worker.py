import json
import logging

from sqlalchemy import select

from app.config.database import SessionLocal
from app.detection.expiry_engine import run_expiry_scan_for_org
from app.models.entities import Organization
from app.services.audit_service import record_audit_log
from app.utils.time import utc_today

logger = logging.getLogger("stockshield.expiry_worker")
logging.basicConfig(level=logging.INFO)


def run_all_organizations_expiry_scan() -> dict:
    db = SessionLocal()
    try:
        orgs = db.execute(select(Organization)).scalars().all()
        today = utc_today()
        summary = []
        for org in orgs:
            res = run_expiry_scan_for_org(db, org, today)
            record_audit_log(
                db,
                organization_id=org.id,
                actor=None,
                action="expiry.scheduled_scan",
                entity_type="organization",
                entity_id=org.id,
                details={
                    "updated_batches": res["updated_batches"],
                    "new_alerts_count": res["new_alerts_count"],
                    "estimated_expired_loss": res["estimated_expired_loss"],
                },
                ip_address="eventbridge",
            )
            summary.append(
                {
                    "organization_id": str(org.id),
                    "updated_batches": res["updated_batches"],
                    "new_alerts_count": res["new_alerts_count"],
                }
            )
        db.commit()
        return {"status": "completed", "organizations_scanned": len(orgs), "results": summary}
    finally:
        db.close()


def lambda_handler(event, _context):
    logger.info("Expiry worker invoked: %s", json.dumps(event or {}))
    result = run_all_organizations_expiry_scan()
    logger.info("Expiry scan completed: %s", json.dumps(result))
    return result


if __name__ == "__main__":
    print(json.dumps(run_all_organizations_expiry_scan(), indent=2))
