# StockShield Security Policy

## Supported Versions

| Component | Version | Security Status |
| :--- | :--- | :--- |
| StockShield Web (Next.js 15 / React 19) | `1.x` | Supported |
| StockShield API (Python 3.11 / FastAPI) | `1.x` | Supported |
| StockShield AWS SAM Stack | `1.x` | Supported |

## Implemented Security Baseline

- **Authentication & Session Revocation**: Amazon Cognito (RS256 JWKS with key rotation refresh and `token_use` checks) and signed HS256 tokens (`iss`, `aud`, `exp`, `iat`, `jti`, `ver`), server-side `token_version` revocation on logout/password change/reset/deactivation, and 5-attempt brute-force lockout.
- **Authorization & Separation of Duties**: Centralized `Permission` RBAC matrix across `super_admin`, `manager`, `inventory_staff`, and `auditor`, multi-tenant `organization_id` isolation, facility `store_id` enforcement, self-role protection, and separation-of-duties enforcement on approval reviews.
- **Input & Payload Protection**: Strict `extra="forbid"` Pydantic request schemas, regex and numeric bounds validation, 1 MiB body limit (`413`), strict JSON `Content-Type` enforcement (`415`), and Zod parity schemas on the frontend.
- **Database & Ledger Integrity**: Parameterized SQLAlchemy 2.0 ORM queries, `SELECT ... FOR UPDATE` row locking on stock mutations, `Idempotency-Key` duplicate prevention, negative stock guards, and append-only enforcement on `StockTransaction` and `AuditLog`.
- **Rate Limiting & Edge Protection**: Multi-tier PostgreSQL-backed rate limiter (`rate_limit_buckets`) with `Retry-After` headers paired with API Gateway HTTP API edge throttling (`ThrottlingBurstLimit: 50`, `ThrottlingRateLimit: 25`).
- **Export & Header Hardening**: Spreadsheet formula neutralization on CSV exports, XML escaping on PDF exports, strict Next.js CSP, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## Reporting a Vulnerability

If you discover a security issue in StockShield:

1. Do **not** open a public GitHub issue with exploit details.
2. Send a confidential report to the StockShield Security Team (`security@stockshield.example`) including reproduction steps, affected endpoints, and impact assessment.
3. Expect acknowledgment within 24 hours and a coordinated remediation timeline based on severity.
