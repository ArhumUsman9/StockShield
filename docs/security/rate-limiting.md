# Multi-Layer Rate Limiting Architecture

## 1. Defense Layers

1. **AWS API Gateway Edge Throttling (`infra/template.yaml`)**:
   - `DefaultRouteSettings` configures `ThrottlingRateLimit: 25` requests/sec and `ThrottlingBurstLimit: 50` across the `$default` stage to absorb bursts before Lambda invocation.
2. **Application Distributed Rate Limiter (`backend/app/middleware/rate_limit.py`)**:
   - Persists counters in the PostgreSQL/SQLite `rate_limit_buckets` table (`SELECT ... FOR UPDATE` on PostgreSQL) so all Lambda/container instances share consistent rate-limit state without paid external cache clusters.
   - Returns `HTTP 429 Too Many Requests` with a `Retry-After` header (seconds until window reset) and emits a structured `rate_limit.exceeded` security log event.

## 2. Endpoint Rate-Limit Tiers

| Tier | Default Limit | Window | Key Scope | Applied Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| `login` | `5` requests | `60s` | Client IP | `POST /api/v1/auth/login` |
| `password_reset` | `3` requests | `15m` (`900s`) | Client IP | `POST /api/v1/auth/password-reset/request`, `/confirm` |
| `register` | `5` requests | `1h` (`3600s`) | Client IP | `POST /api/v1/auth/bootstrap`, `/register` |
| `read` | `60` requests | `60s` | User ID | Dashboard, stores, catalog, batches, movements, counts, alerts, approvals, audit, settings |
| `mutation` | `20` requests | `60s` | User ID | Create/update products, batches, movements, transfers, counts, alerts, approvals, users, settings |
| `reports` | `5` requests | `10m` (`600s`) | User ID | `GET /api/v1/reports/export` |
| `search` | `30` requests | `60s` | User ID | `GET /api/v1/products?search=...`, `GET /api/v1/batches?search=...` |

## 3. Spoofing-Resistant IP Extraction

`get_client_ip(request)` (`backend/app/middleware/auth.py`) prevents `X-Forwarded-For` header spoofing:
- In AWS Lambda, it reads the authoritative API Gateway `requestContext.http.sourceIp`.
- Behind configured reverse proxies (`TRUSTED_PROXY_COUNT > 0`), it parses valid IP addresses and selects the rightmost untrusted hop.
- Otherwise (`TRUSTED_PROXY_COUNT == 0`), it uses the direct socket address (`request.client.host`) and ignores untrusted `X-Forwarded-For` headers.
