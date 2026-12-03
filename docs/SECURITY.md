# Security

## Threat model

Assets: user credentials, API keys, session tokens, subscription state, market data integrity.
Adversaries considered: anonymous internet, authenticated users attacking other accounts, key
holders probing quota/limit logic, and anyone who can tamper with upstream market data.

## Authentication and sessions

- Passwords: bcrypt (`BCRYPT_ROUNDS`, default 12), minimum 10 characters with mixed case and a digit.
- Access tokens: short-lived JWT (`JWT_ACCESS_TTL`, default 15m), HS256, verified on every request.
- Refresh tokens: opaque random 48-byte values, **stored hashed**, rotated on every use.
  Reuse of a rotated token revokes the whole session family (theft detection).
- Sessions are recorded (`Session` rows: user agent, IP, expiry) and revocable; password reset
  and password change revoke every session.
- Cookies are httpOnly + SameSite=Lax + Secure in production; the frontend is same-origin via the
  Next.js proxy so no token ever needs to live in `localStorage`.
- Email verification and password reset tokens are single-use, hashed at rest, with short TTLs.
  `forgot-password` returns an identical response for known and unknown addresses (no enumeration).
- Google OAuth is optional; the callback is state-checked and links to an existing verified email
  rather than silently creating a second identity.
- Login lockout: repeated failures per email+IP are counted in Redis and rejected with 429.

## Authorization

- RBAC: `USER`, `DEVELOPER`, `ADMIN`, `SUPERADMIN` roles mapped to permission rows.
- `RolesGuard` + `@Roles()` on every admin route; `PermissionGuard` for finer checks.
- All user-scoped queries filter by `userId` from the verified token, never from a request body.
- Admins can suspend accounts and change roles; every such action writes an `AuditLog` row with
  actor, action, target, IP and metadata.

## API keys

- Format `cp_<mode>_<prefix>_<secret>`; the public `prefix` is indexed for lookup, the secret is
  never stored.
- Storage: `SHA-256(pepper || fullKey)`. The pepper is an environment secret, so a database dump
  alone cannot be brute-forced offline into working keys.
- Lookup is by prefix, then constant-time comparison of hashes (`crypto.timingSafeEqual`).
- Optional expiry, immediate revocation, per-key usage counters, last-used tracking.
- Keys are shown exactly once at creation; the list endpoint only returns `cp_<prefix>…`.
- API key values are never logged: the request logger records method, path, status, duration and
  request id only.

## Rate limiting and quotas

- Per-key per-minute limits enforced with Redis `INCR` + `EXPIRE` (atomic, replica-safe).
- Monthly quota reserved **before** the handler runs and refunded on 4xx/5xx, so failures are not
  billed and concurrent requests cannot overshoot.
- Anonymous/first-party endpoints have IP-based limits at the application layer and a separate
  nginx zone, so a single client cannot exhaust the API.
- Gateway subscriptions are capped per connection; the upstream Binance connection is shared and
  never created per visitor.

## Input handling and output encoding

- Global `ValidationPipe` with `whitelist: true` strips unknown properties; DTOs are class-validator.
- Decimal inputs are validated as strings; no `eval`, no dynamic SQL, no string-interpolated queries
  (Prisma parameterizes everything).
- React escapes by default; there is no `dangerouslySetInnerHTML` in the codebase.
- The Next.js proxy only forwards `/api/*` to a fixed internal target — no open proxy.
- Search inputs are length-limited and used only in `contains` filters.

## Transport and headers

- TLS 1.2/1.3 only, HSTS (1 year, includeSubDomains), no weak ciphers.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy:
  strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, `server_tokens off`.
- CORS is an explicit allowlist (`CORS_ORIGINS`) with credentials enabled only for those origins.

## Secrets

- All secrets come from environment variables; `.env` is git-ignored and `.env.example` holds no
  real values.
- Config is validated at boot (`config.validation.ts`): a missing JWT secret, pepper or database
  URL fails fast instead of running insecure defaults.
- Nothing sensitive is written to logs; `MAIL_DRIVER=console` only logs links in development.

## Infrastructure

- Containers run as non-root users (uid 10001/10002) with no `privileged` flag and no host mounts.
- PostgreSQL and Redis are on an `internal: true` network and publish no ports.
- Redis uses `protected-mode` and is not exposed; `maxmemory-policy volatile-lru` avoids evicting
  queue data under pressure.
- Images are pinned (`postgres:16-alpine`, `redis:7-alpine`, `nginx:1.27-alpine`, `node:22-bookworm-slim`).
- Dependency and image scanning should run in CI (`npm audit`, `docker scout`); see `TESTING.md`
  for what this delivery did and did not run.

## Known gaps (honest list)

- No CSRF token: session cookies are `SameSite=Lax` and state-changing requests are same-origin
  JSON, which blocks classic form CSRF, but a dedicated double-submit token is not implemented.
- No MFA/TOTP yet; email + password and Google OAuth only.
- No per-user IP allowlisting for API keys.
- Webhook handling verifies the Stripe signature over the raw body; replay protection relies on
  Stripe's event ids being idempotent in our `PaymentEvent` table, which is implemented but not
  load-tested.
- Rate limiting is per-key/per-IP, not per-account across all keys of one user.
