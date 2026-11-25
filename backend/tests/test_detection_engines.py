from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from app.detection.expiry_engine import ExpiryThresholds, classify_expiry_status, run_expiry_scan_for_org
from app.detection.loss_engine import evaluate_stock_variance
from app.models.entities import Batch, ExpiryStatus, Organization, Product, Store


def test_five_tier_expiry_classification_and_scan(db_session):
    ref = date(2026, 11, 25)
    thresholds = ExpiryThresholds()

    assert classify_expiry_status(ref - timedelta(days=1), ref, thresholds)[0] == ExpiryStatus.EXPIRED
    assert classify_expiry_status(ref + timedelta(days=10), ref, thresholds)[0] == ExpiryStatus.CRITICAL
    assert classify_expiry_status(ref + timedelta(days=45), ref, thresholds)[0] == ExpiryStatus.WARNING
    assert classify_expiry_status(ref + timedelta(days=75), ref, thresholds)[0] == ExpiryStatus.UPCOMING
    assert classify_expiry_status(ref + timedelta(days=120), ref, thresholds)[0] == ExpiryStatus.SAFE

    org = Organization(name="Expiry Org", slug="expiry-org")
    db_session.add(org)
    db_session.flush()
    store = Store(organization_id=org.id, code="ST-01", name="Main Hub")
    db_session.add(store)
    db_session.flush()
    prod = Product(
        organization_id=org.id,
        sku="BIO-01",
        name="Biologic Serum",
        unit_cost=Decimal("50.00"),
        selling_price=Decimal("90.00"),
        min_stock_level=5,
    )
    db_session.add(prod)
    db_session.flush()

    b_expired = Batch(
        organization_id=org.id,
        store_id=store.id,
        product_id=prod.id,
        batch_number="EXP-001",
        expiry_date=date.today() - timedelta(days=2),
        purchase_price=Decimal("50.00"),
        selling_price=Decimal("90.00"),
        initial_qty=10,
        current_qty=10,
    )
    b_crit = Batch(
        organization_id=org.id,
        store_id=store.id,
        product_id=prod.id,
        batch_number="CRIT-001",
        expiry_date=date.today() + timedelta(days=7),
        purchase_price=Decimal("50.00"),
        selling_price=Decimal("90.00"),
        initial_qty=10,
        current_qty=6,
    )
    db_session.add_all([b_expired, b_crit])
    db_session.commit()

    scan_result = run_expiry_scan_for_org(db_session, org, date.today())
    db_session.commit()

    assert scan_result["new_alerts_count"] == 2
    assert scan_result["estimated_expired_loss"] == 500.0
    assert b_expired.quarantined is True

    # Running again same day must not create duplicate active alerts
    second_scan = run_expiry_scan_for_org(db_session, org, date.today())
    assert second_scan["new_alerts_count"] == 0


def test_variance_and_cycle_count_snapshot_with_suspicious_adjustment(client):
    v_short, t_short, imp_short = evaluate_stock_variance(100, 92, Decimal("25.00"))
    assert v_short == -8
    assert t_short == "shortage"
    assert imp_short == Decimal("200.00")

    boot = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Detect Corp",
            "full_name": "Manager User",
            "email": "mgr@stockshield.io",
            "password": "MgrPassword#2026",
            "load_sample_data": False,
        },
    ).json()
    headers = {"Authorization": f"Bearer {boot['access_token']}"}
    store_id = client.get("/api/v1/stores", headers=headers).json()[0]["id"]

    prod = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "DET-100",
            "name": "High-Value Diagnostic Cartridge",
            "unit_cost": 100.0,
            "selling_price": 175.0,
            "min_stock_level": 10,
        },
    ).json()

    batch = client.post(
        "/api/v1/batches",
        headers=headers,
        json={
            "product_id": prod["id"],
            "store_id": store_id,
            "batch_number": "LOT-DET-1",
            "expiry_date": (date.today() + timedelta(days=180)).isoformat(),
            "purchase_price": 100.0,
            "selling_price": 175.0,
            "initial_qty": 100,
        },
    ).json()

    # Large negative manual adjustment without reason_code/notes -> triggers suspicious alert
    adj = client.post(
        "/api/v1/movements",
        headers=headers,
        json={
            "batch_id": batch["id"],
            "movement_type": "manual_adjustment",
            "adjustment_direction": "decrease",
            "quantity": 30,
            "reason_code": "",
            "notes": "",
        },
    )
    assert adj.status_code == 201
    assert adj.json()["risk_score"] >= 50
    assert len(adj.json()["triggered_rules"]) >= 2

    # Start cycle count snapshot (expected_qty = 70), count 62 -> shortage alert
    sc = client.post(
        "/api/v1/stock-counts",
        headers=headers,
        json={"store_id": store_id, "notes": "Spot check"},
    )
    assert sc.status_code == 201
    sc_id = sc.json()["id"]
    assert sc.json()["items"][0]["expected_qty"] == 70

    submit = client.post(
        f"/api/v1/stock-counts/{sc_id}/submit",
        headers=headers,
        json={
            "items": [{"batch_id": batch["id"], "physical_qty": 62}],
            "complete_session": True,
        },
    )
    assert submit.status_code == 200
    assert submit.json()["items"][0]["variance_qty"] == -8
    assert submit.json()["items"][0]["discrepancy_type"] == "shortage"

    alerts = client.get("/api/v1/alerts", headers=headers).json()
    alert_types = {a["alert_type"] for a in alerts}
    assert "stock_shortage" in alert_types
