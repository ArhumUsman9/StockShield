# Authentication, Session Revocation & RBAC

## 1. Authentication Modes (`AUTH_MODE=hybrid|cognito|local`)

- **Cognito RS256 Verification**: Fetches and caches Cognito JWKS with a 1-hour TTL (forcing refresh on unknown `kid`), validates RS256 signature, `issuer`, `audience`, `exp`, and `token_use` (`access` or `id`).
- **Signed Application JWTs**: Issued with `sub`, `org_id`, `role`, `ver` (`token_version`), `jti`, `iss` (`stockshield-api`), `aud` (`stockshield-web`), `iat`, and `exp`.
- **Password Policy & Hashing**: Passwords require 8–128 characters with uppercase, lowercase, and numeric characters (Cognito User Pool configured at minimum length 10). Passwords are hashed using `bcrypt` with 12 rounds (`pass` never logged or returned in API responses).

## 2. Session Revocation & Brute-Force Protection

- **Immediate Revocation (`token_version`)**: Calling `POST /api/v1/auth/logout`, changing password, confirming a password reset, changing a user's role, or deactivating a user increments `users.token_version`, invalidating all previously issued tokens immediately.
- **Account Lockout**: `5` consecutive failed logins lock the account (`locked_until`) for `15` minutes and return `429 Too Many Requests` with a `Retry-After` header.
- **In-Memory Client Token Storage**: The Next.js SPA stores the bearer token strictly in React memory (`lib/auth-context.tsx`)—never in `localStorage` or `sessionStorage`.

## 3. Role-Based Access Control (RBAC) Matrix

Centralized in `backend/app/middleware/rbac.py` (`Permission` enum + `require_permission`):

| Capability | `super_admin` | `manager` | `inventory_staff` | `auditor` |
| :--- | :---: | :---: | :---: | :---: |
| Dashboard & Store Read | Yes | Yes | Store-scoped | Yes |
| Manage Stores & Users | Yes | Yes (non-SuperAdmin) | No | Read users only |
| Catalog & Batch Write | Yes | Yes | Store-scoped | No |
| Archive Products | Yes | Yes | No | No |
| Stock Movements & Transfers | Yes | Yes | Store-scoped (gated) | No |
| Request Adjustment Approval | Yes | Yes | Store-scoped | No |
| Review / Approve Adjustments | Yes | Yes (non-self) | No | No |
| Triage Alerts | Yes | Yes | Store-scoped | Yes |
| Resolve / Close Alerts | Yes | Yes | No | Yes |
| Audit Logs & Notification Logs | Yes | Yes | No | Yes |
| Organization Settings Write | Yes | Yes | No | No |
| Report Export (CSV / PDF) | Yes | Yes | Yes | Yes |
