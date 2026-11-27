# Security Summary

**Reviewed Files**: 34
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Session Revocation | `backend/app/services/auth_service.py` | 41 | Issued JWTs remained valid until expiration even after logout, password reset, or account deactivation. | High | Fixed | Added `ver` (`token_version`), `iss`, `aud`, and `jti` claims validated against `users.token_version`, plus `POST /api/v1/auth/logout` and automatic version increments on password change, reset, deactivation, and role updates. |
| Brute-Force Protection | `backend/app/routers/auth.py` | 150 | Failed login attempts had no per-account lockout state, allowing slow password guessing across windows. | High | Fixed | Added `failed_login_attempts` and `locked_until` on `users`, enforcing temporary account lockouts (`429` with `Retry-After`) after 5 failed attempts. |
| Client IP Spoofing & Rate Limiting | `backend/app/middleware/rate_limit.py` | 41 | In-memory rate limiting did not persist across Lambda invocations and auth IP detection could be influenced by untrusted forwarded headers. | High | Fixed | Implemented PostgreSQL-backed `rate_limit_buckets` with row locking across 7 tiers (`login`, `password_reset`, `register`, `read`, `mutation`, `reports`, `search`) and trusted AWS `sourceIp` / `TRUSTED_PROXY_COUNT` extraction in `get_client_ip`. |
| Centralized RBAC & Separation of Duties | `backend/app/middleware/rbac.py` | 35 | Route permissions were scattered across individual endpoints and lacked uniform separation-of-duties checks on approval reviews. | High | Fixed | Introduced centralized `Permission` matrix (`require_permission`), blocked self-role modifications, and rejected self-approvals (`requested_by_id == reviewer.id`) in `stock_service.py`. |
| Input Validation & Payload Limits | `backend/app/main.py` | 51 | Requests lacked a strict 1 MiB body size cap, strict `application/json` enforcement on mutations, and uniform `extra="forbid"` rejection across schemas. | Medium | Fixed | Added `security_and_request_guard` (`413` > 1 MiB, `415` non-JSON) and `_StrictRequest` (`extra="forbid"`, whitespace trimming, control-character stripping, regex & Decimal bounds) across all Pydantic schemas. |
| Duplicate Stock Submission & Ledger Tampering | `backend/app/services/stock_service.py` | 132 | Rapid retries of outbound stock adjustments could double-deduct inventory, and ORM layers lacked an explicit append-only guard on audit/ledger tables. | High | Fixed | Enforced `Idempotency-Key` uniqueness `(organization_id, idempotency_key)` returning `409 Conflict`, row-level locking via `SELECT ... FOR UPDATE`, and a SQLAlchemy `before_flush` guard blocking updates/deletes on `AuditLog` and `StockTransaction`. |
| CSV Formula & PDF Markup Injection | `backend/app/services/report_service.py` | 257 | Exported organization titles or product fields starting with `=`, `+`, `-`, `@` or XML characters could trigger spreadsheet formulas or ReportLab markup errors. | Medium | Fixed | Neutralized CSV cells with `sanitize_csv_cell`, escaped ReportLab `Paragraph` text via `html.escape`, sanitized `Content-Disposition` filenames, and enforced `AES256` S3 uploads. |
| API Proxy Origin & Header Hardening | `app/api/v1/[...path]/route.ts` | 6 | State-changing proxy requests lacked an `Origin` check and Next.js responses lacked strict Content Security Policy and browser hardening headers. | Medium | Fixed | Enforced same-origin `Origin` checks (`403`), payload/content-type limits, URL-encoded path segments, and strict CSP, HSTS (prod), `nosniff`, `Referrer-Policy`, and `Permissions-Policy` in `next.config.ts`. |
| Search Wildcard & Cross-Org Validation | `backend/app/routers/catalog.py` | 81 | User search queries passed raw `%` / `_` wildcards into `ILIKE`, and cross-entity references needed consistent tenant verification. | Medium | Fixed | Escaped `ILIKE` metacharacters (`\`, `%`, `_`) across search filters and enforced `organization_id` ownership checks on `category_id`, `supplier_id`, `store_id`, and `assigned_to_id`. |
| AWS Free-Tier Cloud Hardening | `infra/template.yaml` | 245 | S3 bucket policies, SNS TLS enforcement, SQS SSE, API Gateway access logging/throttling, RDS TLS, and CloudWatch security alarms were incomplete. | Medium | Fixed | Added `ReportsBucketPolicy` (TLS + `AES256`), `AlertsTopicPolicy` + SNS KMS, SQS SSE, HTTP API access logs + throttling, RDS `?sslmode=require`, and CloudWatch security anomaly & suspicious stock alarms. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Credentials | `.env.example`, `infra/template.yaml` | Signing keys and database passwords are loaded from Secrets Manager / environment variables and never hardcoded in frontend or backend source files. |
| SQL Queries | `backend/app/routers/*.py` | All queries use SQLAlchemy 2.0 parameterized `select()` statements with zero raw string interpolation. |
| Password Storage | `backend/app/services/auth_service.py` | Passwords use bcrypt (`12` rounds) with complexity enforcement (`validate_password_strength`), and `password_hash` is excluded from all API responses. |
| Client DOM Rendering | `app/`, `components/` | Verified zero raw HTML rendering (`dangerouslySetInnerHTML`/`innerHTML`), zero `eval()`, and zero persistent `localStorage`/`sessionStorage` token storage. |

## PoC Verification

### Unrevoked Session Token After Logout or Password Change
#### Summary
| Field | Value |
|---|---|
| Issue Type | Stale Session Token Acceptance |
| Impact | High |
| Affected File | `backend/app/services/auth_service.py:131` |
| Test Scenario | Replay a valid Bearer JWT against `GET /api/v1/auth/me` immediately after calling `POST /api/v1/auth/logout` or `POST /api/v1/auth/change-password`. |

#### How It Was Fixed
Issued HS256 JWTs embed `ver` matching `users.token_version`, `iss`, and `aud`. Calling logout or changing/resetting a password atomically increments `users.token_version` in the database so prior tokens are rejected immediately.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/v1/auth/logout` invokes `revoke_user_sessions()` at `backend/app/routers/auth.py:194` | `users.token_version` increments and commits |
| 2 | Replayed request hits `get_current_user` -> `decode_and_resolve_user()` at `backend/app/services/auth_service.py:131` | Signature/claims decode cleanly |
| 3 | Token `ver` claim is compared against `user.token_version` at `backend/app/services/auth_service.py:157` | Version mismatch returns `None` -> HTTP `401` |

#### Conclusion
**Fix Verified** - Replayed JWTs issued prior to logout, password change, password reset, role change, or deactivation are immediately rejected with `401 Unauthorized`.

### Spreadsheet Formula Injection in CSV Inventory Exports
#### Summary
| Field | Value |
|---|---|
| Issue Type | Export Formula Injection |
| Impact | Medium |
| Affected File | `backend/app/services/report_service.py:257` |
| Test Scenario | Create a product named `=CMD('calc')` and export `/api/v1/reports/export?report_type=inventory&format=csv`. |

#### How It Was Fixed
Every header and data cell passed to `csv.writer` in `render_csv_bytes` runs through `sanitize_csv_cell`, which prefixes any leading `=`, `+`, `-`, `@`, tab, or carriage return with a literal single quote (`'`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | CSV export request reaches `export_report` (`backend/app/routers/reports.py`) | Dataset built via `build_report_dataset` |
| 2 | Rows enter `render_csv_bytes` at `backend/app/services/report_service.py:262` | Calls `sanitize_csv_cell(cell)` on every cell |
| 3 | `sanitize_csv_cell` (`backend/app/utils/security.py`) detects leading `=` | Outputs `'=CMD('calc')` with `X-Content-Type-Options: nosniff` |

#### Conclusion
**Fix Verified** - Formula-prefixed cell values are neutralized before CSV serialization and cannot execute when opened in spreadsheet applications.

### Rate Limit Bypass via Spoofed `X-Forwarded-For` Header
#### Summary
| Field | Value |
|---|---|
| Issue Type | Rate-Limit Header Spoofing |
| Impact | High |
| Affected File | `backend/app/middleware/auth.py:26` |
| Test Scenario | Send 6 consecutive login requests while rotating spoofed `X-Forwarded-For` IPs (`203.0.113.1` .. `203.0.113.6`). |

#### How It Was Fixed
`get_client_ip` prioritizes the verified AWS API Gateway `aws.event.requestContext.http.sourceIp` or the direct socket address unless `TRUSTED_PROXY_COUNT > 0`, ignoring arbitrary client-supplied `X-Forwarded-For` values.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests arrive at `POST /api/v1/auth/login` (`backend/app/routers/auth.py:124`) | Invokes `enforce_auth_rate_limit(request, db, tier="login")` |
| 2 | `enforce_rate_limit` calls `get_client_ip(request)` at `backend/app/middleware/auth.py:26` | Ignores spoofed `X-Forwarded-For` when `trusted_proxy_count == 0` |
| 3 | Counter for real client IP reaches 5 within 60s at `backend/app/middleware/rate_limit.py:78` | 6th attempt returns `429` with `Retry-After` header |

#### Conclusion
**Fix Verified** - Rotating arbitrary `X-Forwarded-For` headers does not reset or evade login, registration, reset, search, or report rate limits.

### Cross-Tenant Privilege Escalation & Self-Approval Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Authorization & Separation-of-Duties Bypass |
| Impact | High |
| Affected File | `backend/app/services/stock_service.py:552` |
| Test Scenario | Inventory staff attempts to create a user (`POST /api/v1/users`), modify their own role, or approve their own pending stock adjustment (`POST /api/v1/approvals/{id}/review`). |

#### How It Was Fixed
Every route enforces centralized `Permission` grants via `require_permission(...)`, role updates reject self-modification, and `review_approval` blocks approval when `approval.requested_by_id == reviewer.id`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-admin calls `POST /api/v1/users` (`backend/app/routers/users.py`) | `require_permission(Permission.USERS_WRITE)` returns `403` |
| 2 | Manager requests an adjustment creating a pending `Approval` | `approval.requested_by_id` stores requester's UUID |
| 3 | Same user posts to `/api/v1/approvals/{id}/review` (`backend/app/services/stock_service.py`) | Self-review guard raises HTTP `403` (`separation of duties`) |

#### Conclusion
**Fix Verified** - Least-privilege role boundaries, organization/store scoping, and dual-control approval enforcement block unauthorized privilege escalation and self-approval.
