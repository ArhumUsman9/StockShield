# API & Database Security

## 1. API Hardening (`backend/app/main.py` & `app/api/v1/[...path]/route.ts`)

- **Strict CORS**: Configured via `CORS_ORIGINS` allowlist (`GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`) with explicit header allowlist (`Authorization`, `Content-Type`, `Idempotency-Key`, `X-Request-ID`).
- **Payload & Media Enforcement**: Requests over 1 MiB fail with `413`; non-JSON mutations fail with `415`.
- **Pagination Caps**: List endpoints restrict `page <= 10000` and `page_size <= 200` (audit logs capped at `500`).
- **Sanitized Error Handling**: Unhandled exceptions log a structured `X-Request-ID` event internally and return a generic `500` JSON response without stack traces, SQL errors, or file paths.
- **Production API Docs Disabled**: `/api/v1/docs` and `/api/v1/openapi.json` are disabled automatically when `ENVIRONMENT=production`.

## 2. Database & Stock Integrity (`backend/app/models/entities.py` & `stock_service.py`)

- **SQL Injection Prevention**: Zero string-concatenated SQL; all queries use SQLAlchemy 2.0 `select()` parameterized bindings. `ILIKE` searches escape `%`, `_`, and `\`.
- **Row-Level Concurrency Locking**: `execute_stock_movement`, `execute_store_transfer`, and `review_approval` lock target `Batch` / `Approval` rows via `.with_for_update()`.
- **Database Check Constraints**: Non-negative constraints on `unit_cost`, `selling_price`, `min_stock_level`, `initial_qty`, and `current_qty`.
- **Idempotent Stock Mutations**: Optional `Idempotency-Key` header or `idempotency_key` body field enforces `uq_tx_org_idempotency_key` (`(organization_id, idempotency_key)`), rejecting duplicate submissions with `409 Conflict`.
- **Append-Only Ledgers**: SQLAlchemy `before_flush` hook blocks ORM modifications or deletions on persisted `StockTransaction` and `AuditLog` rows.
- **Cross-Tenant Isolation**: Every query filters by `organization_id == org.id`, and cross-references (`category_id`, `supplier_id`, `store_id`, `assigned_to_id`) are verified against `org.id`.
