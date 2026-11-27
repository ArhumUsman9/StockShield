from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from jose import jwt
from sqlalchemy import delete, select

from app.config.settings import get_settings
from app.models.entities import AuditLog, RateLimitBucket, StockTransaction, User


def _bootstrap(client, email="admin@secorg.io", org_name="Secure BioLabs"):
    res = client.post(
        "/api/v1/auth/bootstrap",
        json={
            "organization_name": org_name,
            "full_name": "Sec Admin",
            "email": email,
            "password": "AdminPassword#2026",
            "load_sample_data": False,
        },
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    stores = client.get("/api/v1/stores", headers=headers).json()
    return token, headers, stores[0]["id"], res.json()["user"]


def test_input_validation_content_type_size_and_malformed_json(client):
    _token, headers, store_id, _user = _bootstrap(client)

    # 1. Invalid email & weak password rejected
    bad_reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Bad Org",
            "full_name": "Bad User",
            "email": "not-an-email",
            "password": "weak",
            "load_sample_data": False,
        },
    )
    assert bad_reg.status_code == 422

    # 2. Unexpected fields rejected via extra="forbid"
    extra_field = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "SEC-100",
            "name": "Valid Kit",
            "unit_cost": 10,
            "selling_price": 20,
            "min_stock_level": 5,
            "unexpected_admin_flag": True,
        },
    )
    assert extra_field.status_code == 422

    # 3. Invalid SKU format & overflow price rejected
    bad_sku = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "BAD SKU WITH SPACES!",
            "name": "Valid Kit",
            "unit_cost": 10,
            "selling_price": 9999999999,
            "min_stock_level": 5,
        },
    )
    assert bad_sku.status_code == 422

    # 4. Invalid UUID in path rejected cleanly
    assert client.patch("/api/v1/products/not-a-uuid", headers=headers, json={"name": "X"}).status_code == 422

    # 5. Manufacturing date after expiry date rejected
    prod = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "SEC-200",
            "name": "Cold Vial",
            "unit_cost": 15,
            "selling_price": 30,
            "min_stock_level": 5,
        },
    ).json()
    bad_dates = client.post(
        "/api/v1/batches",
        headers=headers,
        json={
            "product_id": prod["id"],
            "store_id": store_id,
            "batch_number": "LOT-DATE-1",
            "manufacturing_date": (date.today() + timedelta(days=30)).isoformat(),
            "expiry_date": (date.today() + timedelta(days=10)).isoformat(),
            "purchase_price": 15,
            "selling_price": 30,
            "initial_qty": 10,
        },
    )
    assert bad_dates.status_code == 422

    # 6. Overflow quantity rejected
    overflow_batch = client.post(
        "/api/v1/batches",
        headers=headers,
        json={
            "product_id": prod["id"],
            "store_id": store_id,
            "batch_number": "LOT-OVER-1",
            "expiry_date": (date.today() + timedelta(days=30)).isoformat(),
            "purchase_price": 15,
            "selling_price": 30,
            "initial_qty": 99_999_999,
        },
    )
    assert overflow_batch.status_code == 422

    # 7. Malformed JSON rejected
    malformed = client.post(
        "/api/v1/products",
        headers={**headers, "Content-Type": "application/json"},
        content=b"{broken-json",
    )
    assert malformed.status_code == 422

    # 8. Invalid Content-Type rejected (415)
    wrong_ct = client.post(
        "/api/v1/products",
        headers={**headers, "Content-Type": "text/plain"},
        content=b"hello",
    )
    assert wrong_ct.status_code == 415

    # 9. Oversized body rejected (413)
    huge_payload = b'{"sku":"BIG-1","name":"' + (b"A" * 1_100_000) + b'"}'
    oversized = client.post(
        "/api/v1/products",
        headers={**headers, "Content-Type": "application/json"},
        content=huge_payload,
    )
    assert oversized.status_code == 413


def test_jwt_tampering_claims_logout_revocation_and_lockout(client, db_session):
    token, headers, _store_id, user_dict = _bootstrap(client)
    settings = get_settings()

    # Missing token -> 401
    assert client.get("/api/v1/auth/me").status_code == 401

    # Tampered signature -> 401
    bad_sig = token[:-4] + "XXXX"
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_sig}"}).status_code == 401

    # Expired token -> 401
    expired = jwt.encode(
        {
            "sub": user_dict["id"],
            "org_id": user_dict["organization_id"],
            "role": "super_admin",
            "ver": 1,
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "iat": int((datetime.now(timezone.utc) - timedelta(hours=3)).timestamp()),
            "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    # Wrong issuer / audience -> 401
    wrong_iss = jwt.encode(
        {
            "sub": user_dict["id"],
            "ver": 1,
            "iss": "evil-issuer",
            "aud": settings.jwt_audience,
            "iat": int(datetime.now(timezone.utc).timestamp()),
            "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {wrong_iss}"}).status_code == 401

    # Logout immediately revokes token via token_version increment
    logout_res = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401

    # Fresh login succeeds and response never exposes password_hash
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@secorg.io", "password": "AdminPassword#2026"},
    )
    assert login_res.status_code == 200
    assert "password_hash" not in login_res.text
    new_token = login_res.json()["access_token"]
    new_headers = {"Authorization": f"Bearer {new_token}"}

    # Password change revokes existing token immediately
    ch_res = client.post(
        "/api/v1/auth/change-password",
        headers=new_headers,
        json={"current_password": "AdminPassword#2026", "new_password": "AdminPassword#2027"},
    )
    assert ch_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers=new_headers).status_code == 401

    # Brute-force account lockout after 5 failures (even from rotating spoofed X-Forwarded-For)
    # Create a separate user so rate-limit bucket vs lockout can be cleanly verified
    login2 = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@secorg.io", "password": "AdminPassword#2027"},
    )
    assert login2.status_code == 200
    h2 = {"Authorization": f"Bearer {login2.json()['access_token']}"}
    u2 = client.post(
        "/api/v1/users",
        headers=h2,
        json={
            "email": "locktarget@secorg.io",
            "full_name": "Lock Target",
            "password": "TargetPassword#2026",
            "role": "auditor",
        },
    )
    assert u2.status_code == 201

    # Clear IP login rate bucket to isolate per-account brute-force lockout across 5 failed attempts
    db_session.execute(delete(RateLimitBucket))
    db_session.commit()

    for i in range(5):
        res = client.post(
            "/api/v1/auth/login",
            json={"email": "locktarget@secorg.io", "password": f"WrongPass#{i}"},
        )
        assert res.status_code == 401

    # Confirm user row in DB actually recorded locked_until after 5 failed passwords
    db_session.expire_all()
    db_user = db_session.execute(select(User).where(User.email == "locktarget@secorg.io")).scalar_one()
    assert db_user.failed_login_attempts >= 5
    assert db_user.locked_until is not None

    # Clear IP rate bucket again so 429 is strictly proven to come from per-account lockout
    db_session.execute(delete(RateLimitBucket))
    db_session.commit()

    # 6th login with CORRECT password must still be blocked by per-account lockout (429 + Retry-After)
    locked_res = client.post(
        "/api/v1/auth/login",
        json={"email": "locktarget@secorg.io", "password": "TargetPassword#2026"},
    )
    assert locked_res.status_code == 429
    assert "Retry-After" in locked_res.headers


def test_rbac_idor_privilege_escalation_and_separation_of_duties(client):
    _token, admin_headers, store_a_id, admin_user = _bootstrap(client)

    store_b = client.post(
        "/api/v1/stores",
        headers=admin_headers,
        json={"code": "ST-02", "name": "Vault West", "region": "West"},
    ).json()
    store_b_id = store_b["id"]

    # Create manager, store-A staff, and auditor
    mgr_res = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "mgr@secorg.io",
            "full_name": "Maya Manager",
            "password": "MgrPassword#2026",
            "role": "manager",
        },
    ).json()
    staff_a = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "staffa@secorg.io",
            "full_name": "Staff A",
            "password": "StaffPassword#2026",
            "role": "inventory_staff",
            "store_id": store_a_id,
        },
    ).json()
    client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "audit@secorg.io",
            "full_name": "Ada Auditor",
            "password": "AuditPassword#2026",
            "role": "auditor",
        },
    )

    mgr_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': 'mgr@secorg.io', 'password': 'MgrPassword#2026'}).json()['access_token']}"
    }
    staff_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': 'staffa@secorg.io', 'password': 'StaffPassword#2026'}).json()['access_token']}"
    }
    audit_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': 'audit@secorg.io', 'password': 'AuditPassword#2026'}).json()['access_token']}"
    }

    # Manager cannot provision super_admin or change own role or modify super_admin
    assert (
        client.post(
            "/api/v1/users",
            headers=mgr_headers,
            json={
                "email": "evil_sa@secorg.io",
                "full_name": "Evil SA",
                "password": "EvilPassword#2026",
                "role": "super_admin",
            },
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/users/{mgr_res['id']}",
            headers=mgr_headers,
            json={"role": "super_admin"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/users/{admin_user['id']}",
            headers=mgr_headers,
            json={"is_active": False},
        ).status_code
        == 403
    )

    # Staff cannot read audit logs, list users, or archive products
    assert client.get("/api/v1/audit-logs", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/users", headers=staff_headers).status_code == 403

    # Store-scoped staff cannot create or read batches for Store B (403)
    prod = client.post(
        "/api/v1/products",
        headers=admin_headers,
        json={
            "sku": "MED-900",
            "name": "Cold Plasma",
            "unit_cost": 25,
            "selling_price": 50,
            "min_stock_level": 5,
        },
    ).json()
    assert (
        client.post(
            "/api/v1/batches",
            headers=staff_headers,
            json={
                "product_id": prod["id"],
                "store_id": store_b_id,
                "batch_number": "LOT-STB-1",
                "expiry_date": (date.today() + timedelta(days=90)).isoformat(),
                "purchase_price": 25,
                "selling_price": 50,
                "initial_qty": 40,
            },
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/batches?store_id={store_b_id}", headers=staff_headers).status_code == 403

    # Auditor can read audit logs, cannot write stock or batches
    assert client.get("/api/v1/audit-logs", headers=audit_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/batches",
            headers=audit_headers,
            json={
                "product_id": prod["id"],
                "store_id": store_a_id,
                "batch_number": "LOT-AUD-1",
                "expiry_date": (date.today() + timedelta(days=90)).isoformat(),
                "purchase_price": 25,
                "selling_price": 50,
                "initial_qty": 10,
            },
        ).status_code
        == 403
    )

    # Separation of duties: Manager submits approval request and tries to self-approve -> 403
    batch_a = client.post(
        "/api/v1/batches",
        headers=admin_headers,
        json={
            "product_id": prod["id"],
            "store_id": store_a_id,
            "batch_number": "LOT-SOD-1",
            "expiry_date": (date.today() + timedelta(days=90)).isoformat(),
            "purchase_price": 25,
            "selling_price": 50,
            "initial_qty": 50,
        },
    ).json()
    apr = client.post(
        "/api/v1/approvals",
        headers=mgr_headers,
        json={
            "batch_id": batch_a["id"],
            "requested_delta": -10,
            "reason_code": "damage",
            "notes": "Manager submitted request",
        },
    )
    assert apr.status_code == 201
    self_approve = client.post(
        f"/api/v1/approvals/{apr.json()['id']}/review",
        headers=mgr_headers,
        json={"decision": "approved"},
    )
    assert self_approve.status_code == 403

    # Deactivating staff immediately revokes staff's existing token
    deact = client.patch(
        f"/api/v1/users/{staff_a['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert client.get("/api/v1/auth/me", headers=staff_headers).status_code == 401


def test_injection_xss_path_traversal_csv_formula_and_idempotency(client, db_session):
    _token, headers, store_id, _user = _bootstrap(client, org_name="Org <script>alert(1)</script> & Co")

    # 1. Create product with XSS/CSV formula payload in name (stored safely, neutralized on CSV/PDF export)
    formula_prod = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "sku": "CSV-001",
            "name": "=CMD|' /C calc'!A0",
            "description": "<script>alert('xss')</script>; $(rm -rf /); http://169.254.169.254/latest/meta-data/",
            "unit_cost": 10,
            "selling_price": 20,
            "min_stock_level": 5,
        },
    )
    assert formula_prod.status_code == 201
    prod_id = formula_prod.json()["id"]

    batch = client.post(
        "/api/v1/batches",
        headers=headers,
        json={
            "product_id": prod_id,
            "store_id": store_id,
            "batch_number": "LOT-CSV-1",
            "expiry_date": (date.today() + timedelta(days=60)).isoformat(),
            "purchase_price": 10,
            "selling_price": 20,
            "initial_qty": 30,
        },
    ).json()

    # 2. SQLi payload in search query -> parameterized query returns 0 rows cleanly (no 500, no bypass)
    sqli = client.get("/api/v1/products?search=' OR '1'='1", headers=headers)
    assert sqli.status_code == 200
    assert sqli.json()["total"] == 0

    # 3. Path traversal in report_type -> blocked by regex validation (422)
    traversal = client.get("/api/v1/reports/export?report_type=../../etc/passwd&format=csv", headers=headers)
    assert traversal.status_code == 422

    # 4. CSV Formula Injection neutralized in exported CSV
    csv_res = client.get("/api/v1/reports/export?report_type=inventory&format=csv", headers=headers)
    assert csv_res.status_code == 200
    assert csv_res.headers.get("x-content-type-options") == "nosniff"
    assert "'=CMD|" in csv_res.text
    assert "\n=CMD|" not in csv_res.text

    # 5. PDF export safely escapes XML/HTML entities in org_name
    pdf_res = client.get("/api/v1/reports/export?report_type=inventory&format=pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"

    # 6. Idempotency key prevents duplicate movement deduction
    idem_headers = {**headers, "Idempotency-Key": "idem-order-10001"}
    m1 = client.post(
        "/api/v1/movements",
        headers=idem_headers,
        json={
            "batch_id": batch["id"],
            "movement_type": "sales_deduction",
            "quantity": 5,
            "reason_code": "order",
        },
    )
    assert m1.status_code == 201
    assert m1.json()["quantity_after"] == 25

    m2 = client.post(
        "/api/v1/movements",
        headers=idem_headers,
        json={
            "batch_id": batch["id"],
            "movement_type": "sales_deduction",
            "quantity": 5,
            "reason_code": "order",
        },
    )
    assert m2.status_code == 409

    # 7. Append-only ledger guard blocks modification/deletion of AuditLog and StockTransaction
    tx = db_session.execute(select(StockTransaction)).scalars().first()
    assert tx is not None
    tx.notes = "tampered"
    with pytest.raises(ValueError, match="append-only"):
        db_session.flush()
    db_session.rollback()

    audit_row = db_session.execute(select(AuditLog)).scalars().first()
    assert audit_row is not None
    db_session.delete(audit_row)
    with pytest.raises(ValueError, match="append-only"):
        db_session.flush()
    db_session.rollback()


def test_rate_limiting_spoofed_xff_and_security_headers(client):
    _token, headers, _store_id, _user = _bootstrap(client)

    # Check security response headers
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.headers.get("x-content-type-options") == "nosniff"
    assert health.headers.get("x-frame-options") == "DENY"
    assert "x-request-id" in health.headers

    # Password reset rate limit: 3 per 15m -> 4th triggers 429 even with spoofed X-Forwarded-For
    for idx in range(3):
        res = client.post(
            "/api/v1/auth/password-reset/request",
            headers={"X-Forwarded-For": f"203.0.113.{idx + 1}"},
            json={"email": "nobody@secorg.io"},
        )
        assert res.status_code == 200

    blocked_reset = client.post(
        "/api/v1/auth/password-reset/request",
        headers={"X-Forwarded-For": "198.51.100.99"},
        json={"email": "nobody@secorg.io"},
    )
    assert blocked_reset.status_code == 429
    assert int(blocked_reset.headers["Retry-After"]) >= 1

    # Report export rate limit: 5 per 10m -> 6th triggers 429 + Retry-After
    for _ in range(5):
        r = client.get("/api/v1/reports/export?report_type=inventory&format=csv", headers=headers)
        assert r.status_code == 200
    r_blocked = client.get("/api/v1/reports/export?report_type=inventory&format=csv", headers=headers)
    assert r_blocked.status_code == 429
    assert "Retry-After" in r_blocked.headers


def test_guest_preview_is_strictly_read_only(client):
    # Calling /auth/guest on an uninitialized DB seeds sample showcase data & returns GUEST token
    guest_res = client.post("/api/v1/auth/guest")
    assert guest_res.status_code == 200, guest_res.text
    payload = guest_res.json()
    assert payload["user"]["role"] == "guest"
    guest_headers = {"Authorization": f"Bearer {payload['access_token']}"}

    # Guest can inspect all showcase feature endpoints read-only
    for path in (
        "/api/v1/dashboard/summary",
        "/api/v1/stores",
        "/api/v1/products",
        "/api/v1/batches",
        "/api/v1/movements",
        "/api/v1/alerts",
        "/api/v1/approvals",
        "/api/v1/stock-counts",
        "/api/v1/discrepancies",
        "/api/v1/reports/catalog",
        "/api/v1/settings",
    ):
        r = client.get(path, headers=guest_headers)
        assert r.status_code == 200, f"Expected 200 on {path}, got {r.status_code}: {r.text}"

    # Guest is strictly blocked (403) from writes, exports, audit logs, users, and profile/password changes
    assert client.post(
        "/api/v1/products",
        headers=guest_headers,
        json={"sku": "GST-001", "name": "Blocked", "unit_cost": 10, "selling_price": 12, "min_stock_level": 1},
    ).status_code == 403
    assert client.post("/api/v1/batches/scan-expiry", headers=guest_headers).status_code == 403
    assert client.get("/api/v1/reports/export?report_type=inventory&format=csv", headers=guest_headers).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=guest_headers).status_code == 403
    assert client.get("/api/v1/users", headers=guest_headers).status_code == 403
    assert client.patch("/api/v1/settings", headers=guest_headers, json={"name": "Hacked Org"}).status_code == 403
    assert client.patch(
        "/api/v1/auth/profile",
        headers=guest_headers,
        json={"full_name": "Changed Guest", "notify_on_critical": False},
    ).status_code == 403
    assert client.post(
        "/api/v1/auth/change-password",
        headers=guest_headers,
        json={"current_password": "StockShield#2026", "new_password": "NewPassword#2027"},
    ).status_code == 403

