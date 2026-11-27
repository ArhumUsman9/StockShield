# Input Validation & Sanitization

## 1. Defense-in-Depth Validation Pipeline

Every mutation passes through three independent validation layers:

1. **Frontend Zod Schemas (`lib/validation.ts`)**: Validates user input before submission (email format, strong password rules, SKU/barcode/store-code/batch regexes, numeric bounds, descending expiry thresholds, and workday hours). Search queries are normalized via `sanitizeSearchInput()` (control characters stripped, capped at 120 characters).
2. **Next.js Proxy & FastAPI HTTP Middleware (`app/api/v1/[...path]/route.ts`, `backend/app/main.py`)**:
   - Rejects payloads above `MAX_REQUEST_BODY_BYTES` (default `1,048,576` bytes / 1 MiB) with `413 Payload Too Large`.
   - Rejects non-JSON `POST`/`PUT`/`PATCH` request bodies with `415 Unsupported Media Type`.
   - Rejects malformed JSON cleanly with `422 Unprocessable Entity`.
3. **Backend Pydantic v2 Schemas (`backend/app/schemas/*.py`)**:
   - All request models inherit `_StrictRequest` (`ConfigDict(extra="forbid", str_strip_whitespace=True)`), rejecting unexpected/mass-assignment fields.
   - Numeric fields enforce bounds (`quantity` in `1..1,000,000`, `Decimal` max digits `12`, scale `2`, max monetary value `10,000,000.00`).
   - Dates enforce `2000-01-01..2100-12-31` and `manufacturing_date <= expiry_date`.
   - Control characters are stripped via `normalize_text()` (`backend/app/utils/security.py`).

## 2. Identifier & Search Safety

- **SKU**: `^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$` (uppercased cleanly).
- **Barcode**: `^[A-Za-z0-9._-]{2,64}$`.
- **Store Code**: `^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$`.
- **Batch Number**: `^[A-Za-z0-9][A-Za-z0-9._/-]{1,79}$`.
- **Idempotency Key**: `^[A-Za-z0-9._:-]{8,80}$`.
- **Wildcard Escaping**: All `ILIKE` filters escape `\`, `%`, and `_` (`escape="\\"`) and cap search terms at 120 characters.
- **CSV & PDF Export Neutralization**: `sanitize_csv_cell()` neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` formula triggers, while `render_pdf_bytes()` escapes HTML/XML entities via `html.escape()`.
