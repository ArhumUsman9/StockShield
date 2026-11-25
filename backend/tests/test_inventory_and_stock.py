from datetime import date, timedelta


def _bootstrap_org(client):
    res = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Ledger Labs",
            "full_name": "Admin One",
            "email": "admin@stockshield.io",
            "password": "AdminPassword#2026",
            "load_sample_data": False,
        },
    )
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    stores = client.get("/api/v1/stores", headers=headers).json()
    return headers, stores[0]["id"]


def test_stock_movements_negative_prevention_quarantine_and_transfers(client):
    headers, store_a_id = _bootstrap_org(client)

    store_b = client.post(
        "/api/v1/stores",
        headers=headers,
        json={"code": "ST-02", "name": "Secondary Hub", "region": "US-West"},
    )
    assert store_b.status_code == 201
    store_b_id = store_b.json()["id"]

    prod = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "MED-500",
            "name": "Sterile Saline 500mL",
            "unit_cost": 15.00,
            "selling_price": 28.00,
            "min_stock_level": 20,
        },
    ).json()

    future_expiry = (date.today() + timedelta(days=120)).isoformat()
    batch = client.post(
        "/api/v1/batches",
        headers=headers,
        json={
            "product_id": prod["id"],
            "store_id": store_a_id,
            "batch_number": "LOT-A100",
            "aisle_bin": "A-01",
            "expiry_date": future_expiry,
            "purchase_price": 15.00,
            "selling_price": 28.00,
            "initial_qty": 50,
        },
    )
    assert batch.status_code == 201
    batch_id = batch.json()["id"]

    # Attempt negative stock deduction -> must reject 400
    overdraw = client.post(
        "/api/v1/movements",
        headers=headers,
        json={
            "batch_id": batch_id,
            "movement_type": "sales_deduction",
            "quantity": 75,
            "reason_code": "order",
        },
    )
    assert overdraw.status_code == 400

    # Valid sales deduction -> drops batch to 20 units (<= min_stock_level -> triggers low_stock alert)
    sale = client.post(
        "/api/v1/movements",
        headers=headers,
        json={
            "batch_id": batch_id,
            "movement_type": "sales_deduction",
            "quantity": 30,
            "reason_code": "pos_fulfillment",
            "notes": "Hospital order #882",
        },
    )
    assert sale.status_code == 201
    assert sale.json()["quantity_after"] == 20

    # Quarantine batch -> outbound sale must be blocked (409)
    q_res = client.post(
        f"/api/v1/batches/{batch_id}/action",
        headers=headers,
        json={"action": "quarantine"},
    )
    assert q_res.status_code == 200
    assert q_res.json()["quarantined"] is True

    blocked_sale = client.post(
        "/api/v1/movements",
        headers=headers,
        json={
            "batch_id": batch_id,
            "movement_type": "stock_out",
            "quantity": 5,
            "reason_code": "dispatch",
        },
    )
    assert blocked_sale.status_code == 409

    # Unquarantine and execute atomic inter-store transfer
    client.post(
        f"/api/v1/batches/{batch_id}/action",
        headers=headers,
        json={"action": "unquarantine"},
    )
    xfer = client.post(
        "/api/v1/movements/transfer",
        headers=headers,
        json={
            "source_batch_id": batch_id,
            "destination_store_id": store_b_id,
            "quantity": 8,
            "notes": "Rebalance to ST-02",
        },
    )
    assert xfer.status_code == 201

    batches_after = client.get("/api/v1/batches", headers=headers).json()["items"]
    qty_by_store = {b["store_id"]: b["current_qty"] for b in batches_after}
    assert qty_by_store[store_a_id] == 12
    assert qty_by_store[store_b_id] == 8
