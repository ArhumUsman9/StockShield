from datetime import date, timedelta


def test_staff_approval_gate_manager_review_and_reports(client):
    boot = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Approval Pharma",
            "full_name": "Super Admin",
            "email": "admin@stockshield.io",
            "password": "AdminPassword#2026",
            "load_sample_data": False,
        },
    ).json()
    admin_headers = {"Authorization": f"Bearer {boot['access_token']}"}
    store_id = client.get("/api/v1/stores", headers=admin_headers).json()[0]["id"]

    client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "operator@stockshield.io",
            "full_name": "Ops Staff",
            "password": "StaffPassword#2026",
            "role": "inventory_staff",
            "store_id": store_id,
        },
    )
    staff_token = client.post(
        "/api/v1/auth/login",
        json={"email": "operator@stockshield.io", "password": "StaffPassword#2026"},
    ).json()["access_token"]
    staff_headers = {"Authorization": f"Bearer {staff_token}"}

    prod = client.post(
        "/api/v1/products",
        headers=admin_headers,
        json={
            "sku": "APR-01",
            "name": "Cryo Vial Box",
            "unit_cost": 40.0,
            "selling_price": 75.0,
            "min_stock_level": 10,
        },
    ).json()

    batch = client.post(
        "/api/v1/batches",
        headers=admin_headers,
        json={
            "product_id": prod["id"],
            "store_id": store_id,
            "batch_number": "LOT-APR-1",
            "expiry_date": (date.today() + timedelta(days=90)).isoformat(),
            "purchase_price": 40.0,
            "selling_price": 75.0,
            "initial_qty": 100,
        },
    ).json()

    # Inventory staff cannot execute >20% reduction directly
    blocked = client.post(
        "/api/v1/movements",
        headers=staff_headers,
        json={
            "batch_id": batch["id"],
            "movement_type": "manual_adjustment",
            "adjustment_direction": "decrease",
            "quantity": 35,
            "reason_code": "breakage",
        },
    )
    assert blocked.status_code == 409

    # Staff submits approval request instead
    apr = client.post(
        "/api/v1/approvals",
        headers=staff_headers,
        json={
            "batch_id": batch["id"],
            "requested_delta": -35,
            "reason_code": "breakage",
            "notes": "Pallet drop on receiving dock",
        },
    )
    assert apr.status_code == 201
    apr_id = apr.json()["id"]

    # Staff cannot approve their own request
    self_review = client.post(
        f"/api/v1/approvals/{apr_id}/review",
        headers=staff_headers,
        json={"decision": "approved"},
    )
    assert self_review.status_code == 403

    # Admin/Manager approves -> commits stock movement atomically (100 -> 65)
    approved = client.post(
        f"/api/v1/approvals/{apr_id}/review",
        headers=admin_headers,
        json={"decision": "approved"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    batches = client.get("/api/v1/batches", headers=admin_headers).json()["items"]
    assert batches[0]["current_qty"] == 65

    # Verify Dashboard Summary & CSV/PDF Report Exports
    dash = client.get("/api/v1/dashboard/summary", headers=admin_headers)
    assert dash.status_code == 200
    assert dash.json()["total_inventory_quantity"] == 65

    csv_res = client.get(
        "/api/v1/reports/export?report_type=inventory_valuation&format=csv",
        headers=admin_headers,
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "APR-01" in csv_res.text

    pdf_res = client.get(
        "/api/v1/reports/export?report_type=loss_suspicious&format=pdf",
        headers=admin_headers,
    )
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"
