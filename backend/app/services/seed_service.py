from datetime import timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.detection.expiry_engine import run_expiry_scan_for_org
from app.models.entities import (
    Alert,
    AlertHistory,
    AlertSeverity,
    AlertStatus,
    AlertType,
    Approval,
    ApprovalStatus,
    Batch,
    Category,
    ExpiryStatus,
    MovementType,
    Organization,
    Product,
    StockCount,
    StockCountItem,
    StockCountStatus,
    StockTransaction,
    Store,
    Supplier,
    User,
    UserRole,
)
from app.services.auth_service import hash_password
from app.utils.time import utc_now, utc_today


def seed_sample_workspace(db: Session, org: Organization, admin_user: User) -> None:
    """Seeds an idempotent realistic enterprise pharmacy/cold-chain dataset on initial bootstrap."""
    today = utc_today()
    now = utc_now()

    stores = [
        Store(organization_id=org.id, code="ST-01", name="Newark Cold-Chain Hub", region="US-East", address="480 Port Newark Rd, NJ"),
        Store(organization_id=org.id, code="ST-02", name="Chicago Central Fulfillment", region="US-Central", address="1920 West Fulton St, IL"),
        Store(organization_id=org.id, code="ST-03", name="Phoenix Dry Distribution", region="US-West", address="745 South 51st Ave, AZ"),
        Store(organization_id=org.id, code="ST-04", name="Atlanta Regional Depot", region="US-South", address="3100 Trade Center Pkwy, GA"),
    ]
    db.add_all(stores)
    db.flush()

    from sqlalchemy import select

    existing_emails = set(
        db.execute(
            select(User.email).where(
                User.email.in_(
                    [
                        "manager@stockshield.io",
                        "staff@stockshield.io",
                        "auditor@stockshield.io",
                        "guest@stockshield.io",
                    ]
                )
            )
        ).scalars().all()
    )

    seeded_users: list[User] = []
    if "manager@stockshield.io" not in existing_emails:
        manager = User(
            organization_id=org.id,
            store_id=stores[0].id,
            email="manager@stockshield.io",
            full_name="Marcus Vance",
            password_hash=hash_password("StockShield#2026"),
            role=UserRole.MANAGER,
            is_active=True,
        )
        seeded_users.append(manager)
    else:
        manager = admin_user

    if "staff@stockshield.io" not in existing_emails:
        staff = User(
            organization_id=org.id,
            store_id=stores[0].id,
            email="staff@stockshield.io",
            full_name="Elena Rostova",
            password_hash=hash_password("StockShield#2026"),
            role=UserRole.INVENTORY_STAFF,
            is_active=True,
        )
        seeded_users.append(staff)
    else:
        staff = admin_user

    if "auditor@stockshield.io" not in existing_emails:
        auditor = User(
            organization_id=org.id,
            store_id=None,
            email="auditor@stockshield.io",
            full_name="Devon Sterling",
            password_hash=hash_password("StockShield#2026"),
            role=UserRole.AUDITOR,
            is_active=True,
        )
        seeded_users.append(auditor)
    else:
        auditor = admin_user

    if "guest@stockshield.io" not in existing_emails:
        guest = User(
            organization_id=org.id,
            store_id=None,
            email="guest@stockshield.io",
            full_name="Guest Viewer",
            password_hash=hash_password("StockShield#2026"),
            role=UserRole.GUEST,
            is_active=True,
        )
        seeded_users.append(guest)

    if seeded_users:
        db.add_all(seeded_users)
        db.flush()

    cat_cold = Category(organization_id=org.id, name="Biologics & Cold Chain", description="2-8C temperature controlled therapeutics")
    cat_rx = Category(organization_id=org.id, name="Controlled & Specialty Rx", description="High-value prescription inventory")
    cat_med = Category(organization_id=org.id, name="Surgical & Sterile Supplies", description="Sterile consumables and kits")
    db.add_all([cat_cold, cat_rx, cat_med])
    db.flush()

    sup_bio = Supplier(organization_id=org.id, name="NordicBio Pharma AB", contact_email="supply@nordicbio.io", phone="+1-800-555-0142", lead_time_days=5)
    sup_mck = Supplier(organization_id=org.id, name="ApexMed Logistics", contact_email="orders@apexmed.io", phone="+1-800-555-0199", lead_time_days=3)
    db.add_all([sup_bio, sup_mck])
    db.flush()

    products = [
        Product(organization_id=org.id, category_id=cat_cold.id, supplier_id=sup_bio.id, sku="SKU-4402", barcode="8901425004402", name="Glargine Insulin Pen 100U/mL", unit_cost=Decimal("68.50"), selling_price=Decimal("112.00"), min_stock_level=60),
        Product(organization_id=org.id, category_id=cat_cold.id, supplier_id=sup_bio.id, sku="SKU-4810", barcode="8901425004810", name="Adalimumab Pre-Filled Syringe 40mg", unit_cost=Decimal("245.00"), selling_price=Decimal("390.00"), min_stock_level=20),
        Product(organization_id=org.id, category_id=cat_rx.id, supplier_id=sup_mck.id, sku="SKU-5104", barcode="8901425005104", name="Meropenem IV 1g Vial Pack", unit_cost=Decimal("32.00"), selling_price=Decimal("58.00"), min_stock_level=80),
        Product(organization_id=org.id, category_id=cat_med.id, supplier_id=sup_mck.id, sku="SKU-6220", barcode="8901425006220", name="Sterile Central Line Catheter Kit", unit_cost=Decimal("44.00"), selling_price=Decimal("79.00"), min_stock_level=45),
        Product(organization_id=org.id, category_id=cat_rx.id, supplier_id=sup_mck.id, sku="SKU-7095", barcode="8901425007095", name="Vancomycin HCl 500mg Lyophilized", unit_cost=Decimal("28.75"), selling_price=Decimal("52.00"), min_stock_level=50),
    ]
    db.add_all(products)
    db.flush()

    batches = [
        Batch(organization_id=org.id, store_id=stores[0].id, product_id=products[0].id, supplier_id=sup_bio.id, batch_number="B-2026-088", aisle_bin="COLD-A04", expiry_date=today + timedelta(days=14), purchase_price=Decimal("68.50"), selling_price=Decimal("112.00"), initial_qty=180, current_qty=138),
        Batch(organization_id=org.id, store_id=stores[0].id, product_id=products[1].id, supplier_id=sup_bio.id, batch_number="B-2026-041", aisle_bin="VAULT-V02", expiry_date=today - timedelta(days=5), purchase_price=Decimal("245.00"), selling_price=Decimal("390.00"), initial_qty=40, current_qty=18, quarantined=True),
        Batch(organization_id=org.id, store_id=stores[1].id, product_id=products[2].id, supplier_id=sup_mck.id, batch_number="B-2026-119", aisle_bin="RX-B11", expiry_date=today + timedelta(days=44), purchase_price=Decimal("32.00"), selling_price=Decimal("58.00"), initial_qty=220, current_qty=165),
        Batch(organization_id=org.id, store_id=stores[2].id, product_id=products[3].id, supplier_id=sup_mck.id, batch_number="B-2026-175", aisle_bin="SURG-C08", expiry_date=today + timedelta(days=75), purchase_price=Decimal("44.00"), selling_price=Decimal("79.00"), initial_qty=140, current_qty=122),
        Batch(organization_id=org.id, store_id=stores[3].id, product_id=products[4].id, supplier_id=sup_mck.id, batch_number="B-2027-012", aisle_bin="DRY-D03", expiry_date=today + timedelta(days=190), purchase_price=Decimal("28.75"), selling_price=Decimal("52.00"), initial_qty=300, current_qty=264),
        Batch(organization_id=org.id, store_id=stores[1].id, product_id=products[0].id, supplier_id=sup_bio.id, batch_number="B-2027-033", aisle_bin="COLD-B01", expiry_date=today + timedelta(days=240), purchase_price=Decimal("68.50"), selling_price=Decimal("112.00"), initial_qty=240, current_qty=210),
    ]
    db.add_all(batches)
    db.flush()

    txs = [
        StockTransaction(
            organization_id=org.id, store_id=stores[0].id, product_id=products[0].id, batch_id=batches[0].id,
            performed_by_id=staff.id, movement_type=MovementType.STOCK_IN, quantity_delta=180,
            quantity_before=0, quantity_after=180, unit_cost_snapshot=Decimal("68.50"),
            reason_code="po_receipt", notes="Cold chain validated receipt", reference_no="PO-88410",
            risk_score=0, risk_level="low", triggered_rules=[], created_at=now - timedelta(days=4),
        ),
        StockTransaction(
            organization_id=org.id, store_id=stores[0].id, product_id=products[0].id, batch_id=batches[0].id,
            performed_by_id=staff.id, movement_type=MovementType.MANUAL_ADJUSTMENT, quantity_delta=-42,
            quantity_before=180, quantity_after=138, unit_cost_snapshot=Decimal("68.50"),
            reason_code="", notes="", reference_no="ADJ-99104",
            risk_score=75, risk_level="high",
            triggered_rules=[
                {"rule": "Large negative adjustment", "points": 35, "detail": "Reduced 42 units (23.3% of batch stock)."},
                {"rule": "Missing adjustment justification", "points": 15, "detail": "Manual adjustment submitted without detailed reason/audit note."},
                {"rule": "Out-of-hours stock mutation", "points": 25, "detail": "Logged outside core dispatch shift."},
            ],
            created_at=now - timedelta(hours=6),
        ),
        StockTransaction(
            organization_id=org.id, store_id=stores[1].id, product_id=products[2].id, batch_id=batches[2].id,
            performed_by_id=manager.id, movement_type=MovementType.SALES_DEDUCTION, quantity_delta=-55,
            quantity_before=220, quantity_after=165, unit_cost_snapshot=Decimal("32.00"),
            reason_code="hospital_fulfillment", notes="Batch dispatch to Mercy General", reference_no="SO-44291",
            risk_score=0, risk_level="low", triggered_rules=[], created_at=now - timedelta(days=1),
        ),
        StockTransaction(
            organization_id=org.id, store_id=stores[3].id, product_id=products[4].id, batch_id=batches[4].id,
            performed_by_id=staff.id, movement_type=MovementType.DAMAGED, quantity_delta=-36,
            quantity_before=300, quantity_after=264, unit_cost_snapshot=Decimal("28.75"),
            reason_code="carton_crush", notes="Forklift pallet compression on outer case", reference_no="DMG-108",
            risk_score=35, risk_level="medium",
            triggered_rules=[{"rule": "Large negative adjustment", "points": 35, "detail": "Reduced 36 units (12.0% of batch stock)."}],
            created_at=now - timedelta(days=2),
        ),
    ]
    db.add_all(txs)
    db.flush()

    sus_alert = Alert(
        organization_id=org.id, store_id=stores[0].id, batch_id=batches[0].id, transaction_id=txs[1].id,
        alert_type=AlertType.SUSPICIOUS_ADJUSTMENT, severity=AlertSeverity.CRITICAL, status=AlertStatus.OPEN,
        title="Suspicious Negative Adjustment (75% Risk): Glargine Insulin Pen 100U/mL",
        message="staff@stockshield.io deducted 42 units ($2,877.00 exposure) on batch B-2026-088 without reason code.",
        risk_score=75, triggered_rules=txs[1].triggered_rules, financial_exposure=Decimal("2877.00"),
        created_at=now - timedelta(hours=6),
    )
    db.add(sus_alert)
    db.flush()
    db.add(AlertHistory(alert_id=sus_alert.id, actor_id=admin_user.id, from_status="none", to_status="open", note="Flagged by StockShield Anomaly Engine."))

    apr = Approval(
        organization_id=org.id, store_id=stores[1].id, batch_id=batches[2].id, requested_by_id=staff.id,
        requested_delta=-40, reason_code="refrigeration_excursion",
        notes="Holdback pending cold-chain QA stability review.", status=ApprovalStatus.PENDING,
        risk_score=55,
        triggered_rules=[{"rule": "Large negative adjustment", "points": 35, "detail": "Requested 24.2% reduction on batch B-2026-119."}],
        created_at=now - timedelta(hours=3),
    )
    db.add(apr)
    db.flush()

    apr_alert = Alert(
        organization_id=org.id, store_id=stores[1].id, batch_id=batches[2].id,
        alert_type=AlertType.PENDING_APPROVAL, severity=AlertSeverity.HIGH, status=AlertStatus.OPEN,
        active_dedupe_key=f"approval:{apr.id}",
        title="Manager Approval Required: Meropenem IV 1g Vial Pack",
        message="staff@stockshield.io requested a -40 unit reduction ($1,280.00 exposure) on B-2026-119.",
        risk_score=55, triggered_rules=apr.triggered_rules, financial_exposure=Decimal("1280.00"),
    )
    db.add(apr_alert)

    sc = StockCount(
        organization_id=org.id, store_id=stores[0].id, created_by_id=auditor.id,
        session_code="CC-20261124-001", cutoff_at=now - timedelta(days=1),
        status=StockCountStatus.COMPLETED, notes="Scheduled cold-chain cycle verification",
        completed_at=now - timedelta(days=1),
    )
    db.add(sc)
    db.flush()
    db.add(
        StockCountItem(
            stock_count_id=sc.id, batch_id=batches[0].id, expected_qty=144, physical_qty=138,
            variance_qty=-6, financial_impact=Decimal("411.00"), discrepancy_type="shortage",
        )
    )
    shortage_alert = Alert(
        organization_id=org.id, store_id=stores[0].id, batch_id=batches[0].id,
        alert_type=AlertType.STOCK_SHORTAGE, severity=AlertSeverity.HIGH, status=AlertStatus.OPEN,
        active_dedupe_key=f"shortage:{sc.id}:{batches[0].id}",
        title="Cycle Count Shortage (-6 units): Glargine Insulin Pen 100U/mL",
        message="Session CC-20261124-001 counted 138 vs 144 expected ($411.00 shortage).",
        risk_score=45,
        triggered_rules=[{"rule": "Physical count variance", "points": 45, "detail": "6-unit shortfall detected during cycle audit."}],
        financial_exposure=Decimal("411.00"),
    )
    db.add(shortage_alert)

    run_expiry_scan_for_org(db, org, today)
    db.flush()
