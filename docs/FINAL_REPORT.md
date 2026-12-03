# CryptoPulse — delivery report

Date: 2026-11-30. Every status below is what was actually built and executed in this workspace.

## Verified by execution

| Check | Result |
| --- | --- |
| Unit tests | 28/28 passed |
| E2E tests (real Postgres + Redis + live Binance) | 37/37 passed |
| Backend build (`nest build`) | clean |
| Frontend build (`next build`) | 17 routes |
| OpenAPI document | OpenAPI 3.0.0, 79 paths, served at `/api/docs` |
| Live data ingested | 859 Binance USDT pairs, real 24h stats, real candles |
| `/api/v1` smoke (keyed) | coins, prices, trending, markets, exchanges, search, assets → all 200 |
| Web pages smoke | 11 routes → all 200 with real data |
| WebSocket | shared gateway delivered live BTC/ETH ticks |
| Worker | `sync-tickers` 2.5s, snapshots, trending, provider health all completed |
| Plan enforcement | 2nd API key on Free → 403 `API_KEY_LIMIT_REACHED`; 1Y history → 403 |

## Module status

**Complete and exercised**

- Binance provider adapter (retries, backoff, timeouts, 429/418/451 failover, weight tracking, capability flags).
- Centralized ingestion: exchange info, 24h tickers, klines, snapshots, retention, trending, collection-run accounting.
- Validation layer: decimal-safe, rejects impossible payloads, flags stale/duplicate/outlier without dropping data.
- Provider abstraction with OKX/Bybit/Coinbase/Kraken adapters present but disabled and unreachable.
- PostgreSQL schema (35 models, NUMERIC money columns, indexes, one committed migration) and Prisma Decimal end to end.
- Auth: register, login, JWT access + rotating hashed refresh tokens, logout, session listing, email verification, password reset, RBAC (USER/DEVELOPER/ADMIN/SUPERADMIN), audit log, login lockout.
- API keys: create (shown once), mask, revoke, expiry, last-used, per-key counters, plan-based key limits, SHA-256+pepper storage.
- Commercial API `/api/v1` with rate limits, monthly quotas, refund-on-error, plan gating, metering headers, structured errors.
- First-party `/api/web` BFF, IP rate-limited.
- Shared WebSocket gateway over one upstream Binance stream, room fan-out, subscription caps, reconnect with replay.
- Redis caching with versioned keys, per-view TTLs, invalidation on ingest, and in-process fallback when Redis is down.
- BullMQ queues + repeatable schedules owned by one process, retries with backoff, dead-letter inspection, graceful shutdown.
- Frontend: home, markets, coin detail with TradingView Lightweight Charts, exchanges, developers, pricing, login/register/verify/forgot/reset, dashboard (overview, API keys, usage, billing, favorites, notifications, sessions), admin panel, error/404/loading states, design system, dark theme, live ticker.
- Health/monitoring endpoints (live/ready/full) surfaced in the admin panel.
- Swagger/OpenAPI, Docker Compose (postgres, redis, api, worker, web, nginx), hardened nginx config, env template, six documents.

**Implemented, not verified end-to-end**

- Stripe billing: checkout session creation, subscription state from webhooks, idempotent `WebhookEvent` handling, cancel-at-period-end, invoice/payment rows. Not tested against a live Stripe account; without keys checkout returns an explicit 503 and the UI shows it.
- Google OAuth: authorization + callback + account linking implemented; not exercised with a real Google client.
- SMTP email: transport implemented; only `MAIL_DRIVER=console` was exercised.
- Docker/nginx: written and reviewed, but **not built or run** — no Docker daemon in this environment.
- Redis outage behaviour: implemented (fallback + health flag); only the healthy path was exercised.

**Not implemented**

- Browser UI automation (Playwright/Cypress) — pages verified by build + HTTP render only.
- Load/performance testing; partitioning of the largest time-series tables (documented as a scaling step).
- MFA/TOTP, CSRF double-submit token, self-service data export/account deletion, legal documents.
- Native mobile apps, order execution, portfolios, price alerts delivery beyond in-app notifications.

## Deliberate product decisions

1. **Binance only, no aggregators.** No CoinGecko, no SDK, no fallback venue. A missing figure stays missing.
2. **No fabricated metrics.** Market cap, supply, dominance and global volume are `null` everywhere, with `exchangeSpecific: true` and the provider named in every response.
3. **One row per pair for current state**, time series in dedicated tables — current market state stays O(1).
4. **Shared realtime connection** — visitor count never multiplies upstream load.
5. **Decimal strings in JSON** — no float corruption of prices, ever.
6. **Fail loudly, not silently**: unconfigured payments return 503 with a message instead of pretending to work.

## Bugs found and fixed during delivery

- Malformed provider decimals crashed ticker validation (would abort a batch) → non-throwing parse with explicit reasons.
- Registration response returned an empty role list → user re-read with roles.
- API key one-time warning reworded to be unambiguous.
- Nest build failed once `test/` entered the compile scope → dedicated `tsconfig.build.json`.

## Remaining work before charging customers

1. Clear commercial redistribution rights for Binance data (see `docs/COMPLIANCE.md`).
2. Publish ToS, privacy, refund policy, SLA.
3. Configure and test Stripe, SMTP and Google OAuth against real accounts.
4. Build and run the Docker stack on the target host; confirm migrations, TLS and health checks there.
5. Add browser E2E tests for the interactive flows.
