# Security Headers & Browser Hardening

StockShield applies defense-in-depth HTTP headers across both the Next.js edge (`next.config.ts`) and the FastAPI API layer (`backend/app/main.py`, `app/api/v1/[...path]/route.ts`).

## 1. Next.js Response Headers (`next.config.ts`)

Every HTML and static route under `/(.*)` receives:

- **`Content-Security-Policy`**:
  - `default-src 'self'`
  - `script-src 'self' 'unsafe-inline'` (includes `'unsafe-eval'` only in non-production development mode for Next.js tooling)
  - `style-src 'self' 'unsafe-inline'`
  - `img-src 'self' data: blob: https:`
  - `font-src 'self' data: https://fonts.gstatic.com`
  - `connect-src 'self' https:`
  - `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`
  - `frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.run.app`
- **`X-Content-Type-Options: nosniff`**
- **`Referrer-Policy: strict-origin-when-cross-origin`**
- **`Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`**
- **`X-DNS-Prefetch-Control: off`**
- **`poweredByHeader: false`** (removes `X-Powered-By: Next.js`)
- **Production-only (`NODE_ENV=production`)**:
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`

## 2. FastAPI & API Proxy Response Headers

All `/api/v1/*` responses include:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Cache-Control: no-store` (prevents shared proxies or browsers from caching sensitive inventory, audit, or authentication responses)
- `X-Request-ID` (propagated or generated per request for correlation)

## 3. Client Storage & Rendering Guarantees

- **Zero raw HTML sinks**: Verified zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval()` calls across `app/`, `components/`, `lib/`, and `hooks/`.
- **In-memory bearer tokens**: Active authentication tokens live in React state (`lib/auth-context.tsx`) rather than `localStorage` or `sessionStorage`, reducing persistent token exposure.
- **Same-origin CSRF guard**: `app/api/v1/[...path]/route.ts` rejects cross-origin `POST`/`PUT`/`PATCH`/`DELETE` requests with `403`.
