# StockShield Threat Model

## 1. Scope & Assets

StockShield protects multi-tenant inventory ledgers, batch expiration metadata, discrepancy cycle counts, financial exposure telemetry, and compliance audit logs.

Primary assets:
- **Tenant Inventory & Valuation Data**: Products, batches, purchase/selling prices, stock quantities.
- **Immutable Operational Ledgers**: `stock_transactions`, `audit_logs`, `approvals`, and `alerts`.
- **Authentication & Authorization Material**: Cognito RS256 tokens, HS256 session tokens, `password_reset_tokens`, Secrets Manager database/JWT secrets.
- **Exported Reports**: S3-archived CSV and PDF inventory/loss reports.

## 2. Trust Boundaries

1. **Browser <-> Next.js Proxy (`/api/v1/[...path]`)**: Enforces `Origin` same-origin checks on state-changing requests, 1 MiB body limits, JSON `Content-Type`, and HTTP security headers (CSP, HSTS, `nosniff`).
2. **API Gateway <-> FastAPI Lambda (`handler`)**: Edge throttling, structured access logs, trusted source IP propagation (`requestContext.http.sourceIp`), and CORS allowlisting.
3. **FastAPI <-> Amazon RDS (PostgreSQL)**: Private VPC subnet isolation, security group restricted to Lambda SG port `5432`, TLS (`sslmode=require`), parameterized SQLAlchemy queries, and row-level locking.
4. **FastAPI <-> Amazon S3 / SNS / SQS**: Least-privilege IAM policies scoped to the reports bucket, alerts topic, and background queue with TLS-only bucket/topic policies and SSE encryption.

## 3. Threats & Implemented Mitigations

| Threat | Mitigation Implemented |
| :--- | :--- |
| Brute-force & credential stuffing | Per-IP login rate limit (`5/min`) + per-account `failed_login_attempts` lockout (`5` failures -> `15m` lock) |
| Stolen/replayed JWT after logout or deactivation | `token_version` claim checked against `users.token_version`; incremented on `/auth/logout`, password reset/change, role change, deactivation |
| Mass assignment & unexpected fields | `ConfigDict(extra="forbid", str_strip_whitespace=True)` on all request schemas |
| Cross-tenant IDOR & facility bypass | Every query filters `organization_id == org.id`; `enforce_store_access` restricts `inventory_staff`; assignee/category/supplier IDs verified against org |
| Self-approval & privilege escalation | `review_approval` blocks `requested_by_id == reviewer.id`; Managers cannot create/edit `super_admin` or alter own role |
| Concurrent double-deduction / negative stock | `SELECT ... FOR UPDATE`, `qty_after >= 0` check + DB check constraints, `Idempotency-Key` unique constraint `(organization_id, idempotency_key)` |
| Spreadsheet CSV formula injection | `sanitize_csv_cell()` prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` in string cells with `'` |
| Audit log tampering | SQLAlchemy `before_flush` listener blocks updates/deletes on `AuditLog` and `StockTransaction` |
| Spoofed `X-Forwarded-For` rate-limit bypass | `get_client_ip()` uses API Gateway `sourceIp` or `request.client.host` unless `TRUSTED_PROXY_COUNT > 0` |
