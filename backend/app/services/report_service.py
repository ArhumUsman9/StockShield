import csv
import io
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, List, Optional, Tuple
from uuid import UUID

import boto3
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.models.entities import (
    Alert,
    AlertType,
    AuditLog,
    Batch,
    ExpiryStatus,
    Organization,
    Product,
    StockCount,
    StockCountItem,
    StockTransaction,
    Store,
    User,
)

REPORT_TYPES = {
    "inventory": "Current Inventory Valuation Report",
    "expiry": "Expiring & Expired Batches Report",
    "movements": "Stock Movements Ledger Report",
    "discrepancies": "Cycle Count Discrepancies Report",
    "stock_loss": "Financial Stock Loss Summary Report",
    "suspicious_activity": "Suspicious Activity & Risk Assessment Report",
    "user_activity": "User Activity & Audit Trail Report",
}

REPORT_ALIASES = {
    "inventory_valuation": "inventory",
    "loss_suspicious": "suspicious_activity",
    "expiring_expired": "expiry",
}


def build_report_dataset(
    db: Session,
    org: Organization,
    report_type: str,
) -> Tuple[str, List[str], List[List[Any]]]:
    report_type = REPORT_ALIASES.get(report_type, report_type)
    if report_type not in REPORT_TYPES:
        raise ValueError(f"Unsupported report type '{report_type}'.")

    title = REPORT_TYPES[report_type]

    if report_type == "inventory":
        headers = ["SKU", "Product Name", "Store", "Batch", "Bin", "Qty", "Unit Cost", "Valuation", "Expiry", "Status"]
        rows_q = db.execute(
            select(Batch, Product, Store)
            .join(Product, Batch.product_id == Product.id)
            .join(Store, Batch.store_id == Store.id)
            .where(Batch.organization_id == org.id)
            .order_by(Product.sku.asc(), Batch.expiry_date.asc())
        ).all()
        rows = [
            [
                p.sku,
                p.name,
                st.code,
                b.batch_number,
                b.aisle_bin,
                b.current_qty,
                f"{b.purchase_price:.2f}",
                f"{(Decimal(b.current_qty) * b.purchase_price):.2f}",
                b.expiry_date.isoformat(),
                b.expiry_status.value,
            ]
            for b, p, st in rows_q
        ]
        return title, headers, rows

    if report_type == "expiry":
        headers = ["SKU", "Product", "Store", "Batch", "Expiry Date", "Tier", "Qty", "At-Risk Value", "Quarantined"]
        rows_q = db.execute(
            select(Batch, Product, Store)
            .join(Product, Batch.product_id == Product.id)
            .join(Store, Batch.store_id == Store.id)
            .where(
                Batch.organization_id == org.id,
                Batch.expiry_status.in_([
                    ExpiryStatus.EXPIRED,
                    ExpiryStatus.CRITICAL,
                    ExpiryStatus.WARNING,
                    ExpiryStatus.UPCOMING,
                ]),
            )
            .order_by(Batch.expiry_date.asc())
        ).all()
        rows = [
            [
                p.sku,
                p.name,
                st.code,
                b.batch_number,
                b.expiry_date.isoformat(),
                b.expiry_status.value.upper(),
                b.current_qty,
                f"{(Decimal(b.current_qty) * b.purchase_price):.2f}",
                "YES" if b.quarantined else "NO",
            ]
            for b, p, st in rows_q
        ]
        return title, headers, rows

    if report_type == "movements":
        headers = ["Timestamp (UTC)", "Store", "SKU", "Batch", "Type", "Delta", "Before", "After", "Risk", "Actor"]
        rows_q = db.execute(
            select(StockTransaction, Product, Batch, Store, User)
            .join(Product, StockTransaction.product_id == Product.id)
            .join(Batch, StockTransaction.batch_id == Batch.id)
            .join(Store, StockTransaction.store_id == Store.id)
            .outerjoin(User, StockTransaction.performed_by_id == User.id)
            .where(StockTransaction.organization_id == org.id)
            .order_by(StockTransaction.created_at.desc())
            .limit(500)
        ).all()
        rows = [
            [
                tx.created_at.isoformat(),
                st.code,
                p.sku,
                b.batch_number,
                tx.movement_type.value,
                tx.quantity_delta,
                tx.quantity_before,
                tx.quantity_after,
                tx.risk_score,
                u.email if u else "system",
            ]
            for tx, p, b, st, u in rows_q
        ]
        return title, headers, rows

    if report_type == "discrepancies":
        headers = ["Session", "Store", "SKU", "Batch", "Expected", "Physical", "Variance", "Type", "Financial Impact"]
        rows_q = db.execute(
            select(StockCountItem, StockCount, Batch, Product, Store)
            .join(StockCount, StockCountItem.stock_count_id == StockCount.id)
            .join(Batch, StockCountItem.batch_id == Batch.id)
            .join(Product, Batch.product_id == Product.id)
            .join(Store, StockCount.store_id == Store.id)
            .where(
                StockCount.organization_id == org.id,
                StockCountItem.discrepancy_type.in_(["shortage", "excess"]),
            )
            .order_by(StockCount.created_at.desc())
        ).all()
        rows = [
            [
                sc.session_code,
                st.code,
                p.sku,
                b.batch_number,
                item.expected_qty,
                item.physical_qty if item.physical_qty is not None else "",
                item.variance_qty if item.variance_qty is not None else "",
                item.discrepancy_type.upper(),
                f"{item.financial_impact:.2f}",
            ]
            for item, sc, b, p, st in rows_q
        ]
        return title, headers, rows

    if report_type == "stock_loss":
        headers = ["Loss Category", "Item / Reference", "Store", "Exposure ($)", "Severity", "Status", "Detected"]
        alerts = db.execute(
            select(Alert, Store)
            .outerjoin(Store, Alert.store_id == Store.id)
            .where(
                Alert.organization_id == org.id,
                Alert.alert_type.in_([
                    AlertType.EXPIRED,
                    AlertType.STOCK_SHORTAGE,
                    AlertType.SUSPICIOUS_ADJUSTMENT,
                ]),
            )
            .order_by(Alert.financial_exposure.desc())
        ).all()
        rows = [
            [
                a.alert_type.value,
                a.title,
                st.code if st else "ORG",
                f"{a.financial_exposure:.2f}",
                a.severity.value.upper(),
                a.status.value,
                a.created_at.isoformat(),
            ]
            for a, st in alerts
        ]
        return title, headers, rows

    if report_type == "suspicious_activity":
        headers = ["Timestamp (UTC)", "Store", "Title", "Risk Score", "Exposure ($)", "Status", "Message"]
        alerts = db.execute(
            select(Alert, Store)
            .outerjoin(Store, Alert.store_id == Store.id)
            .where(
                Alert.organization_id == org.id,
                Alert.alert_type.in_([
                    AlertType.SUSPICIOUS_ADJUSTMENT,
                    AlertType.UNUSUAL_ACTIVITY,
                    AlertType.PENDING_APPROVAL,
                ]),
            )
            .order_by(Alert.risk_score.desc(), Alert.created_at.desc())
        ).all()
        rows = [
            [
                a.created_at.isoformat(),
                st.code if st else "ORG",
                a.title,
                a.risk_score,
                f"{a.financial_exposure:.2f}",
                a.status.value,
                a.message,
            ]
            for a, st in alerts
        ]
        return title, headers, rows

    headers = ["Timestamp (UTC)", "Actor Email", "Action", "Entity Type", "Entity ID", "IP Address"]
    logs = db.execute(
        select(AuditLog)
        .where(AuditLog.organization_id == org.id)
        .order_by(AuditLog.created_at.desc())
        .limit(500)
    ).scalars().all()
    rows = [
        [
            log.created_at.isoformat(),
            log.actor_email,
            log.action,
            log.entity_type,
            log.entity_id,
            log.ip_address or "internal",
        ]
        for log in logs
    ]
    return title, headers, rows


def render_csv_bytes(headers: List[str], rows: List[List[Any]]) -> bytes:
    from app.utils.security import sanitize_csv_cell

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([sanitize_csv_cell(h) for h in headers])
    writer.writerows([[sanitize_csv_cell(cell) for cell in row] for row in rows])
    return buf.getvalue().encode("utf-8")


def render_pdf_bytes(
    org_name: str,
    report_title: str,
    headers: List[str],
    rows: List[List[Any]],
) -> bytes:
    import html
    from app.utils.security import normalize_text

    safe_org_name = html.escape(normalize_text(org_name))
    safe_title = html.escape(normalize_text(report_title))
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=28, rightMargin=28, topMargin=32, bottomMargin=32)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"<b>StockShield Compliance Report</b> — {safe_org_name}", styles["Title"]),
        Spacer(1, 6),
        Paragraph(
            f"{safe_title} | Generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
            styles["Normal"],
        ),
        Spacer(1, 14),
    ]

    display_rows = [headers] + [[str(cell)[:44] for cell in r] for r in rows[:150]]
    if len(display_rows) == 1:
        display_rows.append(["No records matched this report period"] + [""] * (len(headers) - 1))

    table = Table(display_rows, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#101828")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()


def maybe_upload_report_to_s3(
    org_id: UUID,
    filename: str,
    content: bytes,
    content_type: str,
) -> Optional[str]:
    from app.utils.security import sanitize_filename

    settings = get_settings()
    if not settings.s3_reports_bucket:
        return None
    safe_name = sanitize_filename(filename, "stockshield_report.csv")
    try:
        s3 = boto3.client("s3", region_name=settings.aws_region)
        key = f"reports/{org_id}/{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}_{safe_name}"
        s3.put_object(
            Bucket=settings.s3_reports_bucket,
            Key=key,
            Body=content,
            ContentType=content_type,
            ServerSideEncryption="AES256",
        )
        return s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.s3_reports_bucket, "Key": key},
            ExpiresIn=900,
        )
    except Exception:
        return None
