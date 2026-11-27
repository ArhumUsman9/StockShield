# Security Testing & Release Checklist

## 1. Automated Verification Commands

Run all automated suites before every release or infrastructure change:

```bash
# Backend security + functional integration suite (Pytest)
backend/.venv/bin/pytest backend/tests -v

# Frontend validation & loss-engine unit tests
npm test
npx --yes tsx --test lib/inventory-engine.test.ts

# TypeScript, ESLint, and production Next.js build
npm run lint
npm run build

# AWS SAM template syntax validation
backend/.venv/bin/python3 -c "import yaml; class C(yaml.SafeLoader): pass; C.add_multi_constructor('!', lambda l, s, n: None); yaml.load(open('infra/template.yaml'), Loader=C)"
```

## 2. Security Controls Verification Matrix

- **Input Validation & Payload Limits**: `test_input_validation_content_type_size_and_malformed_json` verifies strict `extra="forbid"`, malformed JSON rejection, non-JSON `415`, and `>1 MiB` `413` responses.
- **Authentication & Session Revocation**: `test_jwt_tampering_claims_logout_revocation_and_lockout` verifies tampered signatures, expired tokens, wrong `iss`/`aud`, instant `POST /api/v1/auth/logout` and password-change token revocation, and 5-attempt per-account lockout (`429` + `Retry-After`).
- **RBAC, IDOR & Separation of Duties**: `test_rbac_idor_privilege_escalation_and_separation_of_duties` verifies cross-org isolation, store-scoped staff boundaries, non-admin privilege denial, self-role change prevention, and self-approval blocking.
- **Injection, Traversal & Export Safety**: `test_injection_xss_path_traversal_csv_formula_and_idempotency` verifies `ILIKE` wildcard/SQL injection safety, path traversal filename sanitization, CSV formula neutralization (`=`, `+`, `-`, `@`), PDF XML escaping, `Idempotency-Key` `409` deduplication, and append-only `AuditLog`/`StockTransaction` guards.
- **Rate Limiting & HTTP Headers**: `test_rate_limiting_spoofed_xff_and_security_headers` verifies spoofed `X-Forwarded-For` bypass rejection, `429` + `Retry-After`, and presence of `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store`, and `X-Request-ID`.

## 3. Pre-Deployment Checklist

- [ ] Strong unique `JWT_SECRET_KEY` (>= 32 chars) configured in Secrets Manager / runtime environment (never committed).
- [ ] `ENVIRONMENT=production` set so `/api/v1/docs` and `/api/v1/openapi.json` are disabled and `Strict-Transport-Security` is active.
- [ ] `CORS_ORIGINS` restricted strictly to deployed frontend origin(s).
- [ ] `TRUSTED_PROXY_COUNT` calibrated to match production reverse proxy hops (or `0` when using API Gateway `sourceIp`).
- [ ] PostgreSQL migrations (`alembic upgrade head`) applied with `sslmode=require`.
- [ ] GitHub Actions `.github/workflows/security.yml` checks passing on PR.
