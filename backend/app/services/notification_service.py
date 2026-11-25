import json
import logging
from typing import Optional

import boto3
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.models.entities import Alert, AlertSeverity, NotificationLog, Organization, User, UserRole

logger = logging.getLogger("stockshield.notifications")


def dispatch_alert_notification(
    db: Session,
    org: Organization,
    alert: Alert,
) -> None:
    """
    Publishes high/critical operational alerts to Amazon SNS and/or SQS when configured,
    and persists a NotificationLog audit row for local & cloud traceability.
    """
    settings = get_settings()
    if alert.severity not in (AlertSeverity.HIGH, AlertSeverity.CRITICAL):
        return

    payload = {
        "organization_id": str(org.id),
        "organization_name": org.name,
        "alert_id": str(alert.id),
        "alert_type": alert.alert_type.value,
        "severity": alert.severity.value,
        "title": alert.title,
        "message": alert.message,
        "financial_exposure": str(alert.financial_exposure),
        "risk_score": alert.risk_score,
    }

    if org.notify_sns_enabled and settings.sns_alerts_topic_arn:
        try:
            sns = boto3.client("sns", region_name=settings.aws_region)
            resp = sns.publish(
                TopicArn=settings.sns_alerts_topic_arn,
                Subject=f"[StockShield {alert.severity.value.upper()}] {alert.title}"[:100],
                Message=json.dumps(payload, indent=2),
            )
            db.add(
                NotificationLog(
                    organization_id=org.id,
                    alert_id=alert.id,
                    channel="sns",
                    recipient=settings.sns_alerts_topic_arn,
                    subject=alert.title[:240],
                    status="sent",
                    provider_message_id=resp.get("MessageId", ""),
                )
            )
        except Exception as exc:
            logger.warning("SNS publish failed cleanly: %s", exc)
            db.add(
                NotificationLog(
                    organization_id=org.id,
                    alert_id=alert.id,
                    channel="sns",
                    recipient=settings.sns_alerts_topic_arn,
                    subject=alert.title[:240],
                    status="failed",
                    provider_message_id=str(exc)[:150],
                )
            )

    if settings.sqs_jobs_queue_url:
        try:
            sqs = boto3.client("sqs", region_name=settings.aws_region)
            resp = sqs.send_message(
                QueueUrl=settings.sqs_jobs_queue_url,
                MessageBody=json.dumps({"event": "alert_created", **payload}),
            )
            db.add(
                NotificationLog(
                    organization_id=org.id,
                    alert_id=alert.id,
                    channel="sqs",
                    recipient=settings.sqs_jobs_queue_url,
                    subject=alert.title[:240],
                    status="queued",
                    provider_message_id=resp.get("MessageId", ""),
                )
            )
        except Exception as exc:
            logger.warning("SQS enqueue failed cleanly: %s", exc)

    if org.notify_email_enabled:
        recipients = db.execute(
            select(User).where(
                User.organization_id == org.id,
                User.is_active.is_(True),
                User.notify_on_critical.is_(True),
                User.role.in_([UserRole.SUPER_ADMIN, UserRole.MANAGER]),
            )
        ).scalars().all()
        for recipient in recipients[:5]:
            db.add(
                NotificationLog(
                    organization_id=org.id,
                    alert_id=alert.id,
                    channel="email_queue",
                    recipient=recipient.email,
                    subject=f"[{alert.severity.value.upper()}] {alert.title}"[:240],
                    status="queued_local" if not settings.sns_alerts_topic_arn else "dispatched",
                )
            )
