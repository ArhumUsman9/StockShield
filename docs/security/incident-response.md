# Security Incident Response Runbook

## 1. Security Telemetry & Alert Sources

- **Structured JSON Security Events**: Emitted by `log_security_event()` (`backend/app/utils/security.py`) on `stockshield.security` with `timestamp`, `event`, `severity`, `request_id`, `ip_address`, `user_id`, `org_id`, `path`, `method`, and `status_code`.
- **Immutable Database Audit Ledger**: Every login failure, lockout, role change, approval, stock movement, quarantine, and export writes an append-only row to `audit_logs` (`AuditLog`).
- **CloudWatch Alarms (`infra/template.yaml`)**:
  - `SecurityAnomalyAlarm`: Triggers `AlertsTopic` (SNS) on `>= 15` auth failures, invalid tokens, lockouts, rate-limit hits, or RBAC denials in 5 minutes.
  - `SuspiciousStockAlarm`: Triggers on `>= 3` high-risk stock movements (`stock.suspicious_movement`) in 5 minutes.

## 2. Triage & Containment Procedures

### Compromised User Account or Token
1. Deactivate the account (`PATCH /api/v1/users/{id}` with `is_active: false`) or reset their password (`POST /api/v1/auth/reset-password`). Both immediately increment `users.token_version`, invalidating all issued HS256 tokens across devices.
2. If Amazon Cognito is enabled (`AUTH_MODE=cognito` or `hybrid`), revoke global Cognito refresh tokens via `aws cognito-idp admin-user-global-sign-out`.
3. Inspect `audit_logs` and `stock_transactions` filtered by `actor_id` / `user_id` and `X-Request-ID` to determine blast radius.

### Credential Stuffing or Brute-Force Spike
1. Verify `rate_limit_buckets` and CloudWatch `HttpApiAccessLogGroup` for source IP concentration and verify per-account `locked_until` status.
2. Confirm `TRUSTED_PROXY_COUNT` matches your edge CDN/API Gateway setup so spoofed `X-Forwarded-For` headers are ignored.

### Suspected Signing Secret or Database Credential Leak
1. Rotate `JwtSigningSecret` or `DatabaseCredentialsSecret` in AWS Secrets Manager (`infra/template.yaml`) and redeploy/refresh Lambda environment configuration (`UpdateFunctionConfiguration`).
2. Rotating `JWT_SECRET_KEY` immediately invalidates every active HS256 session token across all tenants.

### Suspicious Stock Shrinkage
1. Review open `suspicious_adjustment` / `rapid_stock_removal` alerts and pending `approvals` in the Approvals Inbox.
2. Lock affected batches via quarantine and export signed compliance evidence (`PDF` / `CSV`) archived in the private `ReportsBucket`.
