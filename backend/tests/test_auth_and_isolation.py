def test_bootstrap_login_rbac_and_org_isolation(client):
    status_res = client.get("/api/v1/auth/bootstrap-status")
    assert status_res.status_code == 200
    assert status_res.json()["needs_bootstrap"] is True

    boot_res = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Acme Pharma",
            "full_name": "Alice Admin",
            "email": "alice@acmepharma.com",
            "password": "StrongPassword#2026",
            "load_sample_data": False,
        },
    )
    assert boot_res.status_code == 201
    admin_token = boot_res.json()["access_token"]
    assert boot_res.json()["user"]["role"] == "super_admin"

    # Bootstrap cannot run twice
    dup_boot = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Second Org",
            "full_name": "Bob",
            "email": "bob@acmepharma.com",
            "password": "StrongPassword#2026",
            "load_sample_data": False,
        },
    )
    assert dup_boot.status_code == 409

    # Create Inventory Staff and Auditor in Acme Pharma
    stores_res = client.get(
        "/api/v1/stores",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert stores_res.status_code == 200
    store_id = stores_res.json()[0]["id"]

    staff_res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "email": "staff@acmepharma.com",
            "full_name": "Sam Staff",
            "password": "StaffPassword#2026",
            "role": "inventory_staff",
            "store_id": store_id,
        },
    )
    assert staff_res.status_code == 201

    auditor_res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "email": "auditor@acmepharma.com",
            "full_name": "Eva Auditor",
            "password": "AuditPassword#2026",
            "role": "auditor",
        },
    )
    assert auditor_res.status_code == 201

    staff_login = client.post(
        "/api/v1/auth/login",
        json={"email": "staff@acmepharma.com", "password": "StaffPassword#2026"},
    )
    assert staff_login.status_code == 200
    staff_token = staff_login.json()["access_token"]

    auditor_login = client.post(
        "/api/v1/auth/login",
        json={"email": "auditor@acmepharma.com", "password": "AuditPassword#2026"},
    )
    assert auditor_login.status_code == 200
    auditor_token = auditor_login.json()["access_token"]

    # RBAC: Staff cannot update org settings or provision users; Auditor cannot create products
    assert (
        client.patch(
            "/api/v1/settings",
            headers={"Authorization": f"Bearer {staff_token}"},
            json={"large_reduction_threshold_pct": 10},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/products",
            headers={"Authorization": f"Bearer {auditor_token}"},
            json={
                "sku": "AUD-999",
                "name": "Unauthorized SKU",
                "unit_cost": 10,
                "selling_price": 20,
                "min_stock_level": 5,
            },
        ).status_code
        == 403
    )

    # Register second isolated organization
    org2_res = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Beta Logistics",
            "full_name": "Ben Beta",
            "email": "ben@stockshield.io",
            "password": "BetaPassword#2026",
            "load_sample_data": False,
        },
    )
    assert org2_res.status_code == 201
    org2_token = org2_res.json()["access_token"]

    # Create a product in Acme Pharma, verify Beta Logistics cannot see or modify it
    prod_res = client.post(
        "/api/v1/products",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "sku": "ACM-101",
            "name": "Acme Sterile Kit",
            "unit_cost": 12.5,
            "selling_price": 24.0,
            "min_stock_level": 10,
        },
    )
    assert prod_res.status_code == 201
    prod_id = prod_res.json()["id"]

    org2_products = client.get(
        "/api/v1/products",
        headers={"Authorization": f"Bearer {org2_token}"},
    )
    assert org2_products.status_code == 200
    assert org2_products.json()["total"] == 0

    cross_patch = client.patch(
        f"/api/v1/products/{prod_id}",
        headers={"Authorization": f"Bearer {org2_token}"},
        json={"name": "Tampered"},
    )
    assert cross_patch.status_code == 404


def test_password_reset_flow(client):
    client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": "Reset Corp",
            "full_name": "Admin User",
            "email": "reset@stockshield.io",
            "password": "OldPassword#2026",
            "load_sample_data": False,
        },
    )
    req_res = client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "reset@stockshield.io"},
    )
    assert req_res.status_code == 200
    reset_token = req_res.json()["dev_reset_token"]

    confirm_res = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={
            "email": "reset@stockshield.io",
            "reset_token": reset_token,
            "new_password": "NewPassword#2026",
        },
    )
    assert confirm_res.status_code == 200

    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@stockshield.io", "password": "OldPassword#2026"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@stockshield.io", "password": "NewPassword#2026"},
    )
    assert new_login.status_code == 200
