# Testing

## What was actually run

Every result below was produced in this workspace against real PostgreSQL, real Redis and the
live Binance public endpoints. Nothing is claimed as passing without a run.

| Suite | Command | Result |
| --- | --- | --- |
| Unit | `npm --workspace @cryptopulse/api run test` | **28 passed / 28** |
| End-to-end | `npm --workspace @cryptopulse/api run test:e2e` | **37 passed / 37** |
| Backend build | `npx nest build` (apps/api) | clean, no type errors |
| Frontend typecheck | `npx tsc --noEmit` (apps/web) | clean |
| Frontend build | `npx next build` (apps/web) | 17 routes compiled |
| Live API smoke | 7 `/api/v1` endpoints with a real key | all `200` |
| Live web smoke | 11 pages over HTTP | all `200` |
| WebSocket smoke | socket.io client subscribing to BTC/ETH | 3 real ticks received |

## Unit tests (`src/**/__tests__`)

- `symbol-normalizer.spec.ts` — symbol normalization, longest-quote splitting (`BTCFDUSD` → `FDUSD`),
  unknown quotes, stablecoin detection.
- `market-validation.service.spec.ts` — positive prices, `high < low`, negative volume, malformed
  decimals, future timestamps, stale-but-valid data, duplicate payload detection, outlier flagging
  without dropping the tick, candle OHLC invariants.
- `decimal.spec.ts` — no float rounding on 30-digit values, percent change, exact summation,
  string serialization; API key generation, prefix extraction, deterministic hashing with pepper,
  constant-time comparison.
- `binance.client.spec.ts` (mocked `undici`) — weight tracking, 451 geo-block failover, retry with
  backoff, no retry on 4xx, malformed JSON rejection, near-rate-limit detection.

## End-to-end tests (`test/*.e2e-spec.ts`)

They boot the real `AppModule` through `Test.createTestingModule` — no controller or service mocks —
and run against a dedicated database (`DATABASE_URL_TEST`), which `global-setup.ts` migrates and seeds.

**`auth.e2e-spec.ts`** — weak password rejection with field detail, registration + token issuance,
password never stored in plaintext (bcrypt prefix asserted), duplicate email 409, wrong password 401,
`/auth/me`, refresh-token rotation with reuse rejection, logout revocation, non-enumerable
`forgot-password`, verification token stored hashed, unauthenticated access to `/users/me` blocked.

**`api.e2e-spec.ts`** — key creation returns the secret once and stores only a 64-char hash (the
response body and the row are asserted not to contain the key), masked listing, missing/invalid key
401s, price response shape plus `X-RateLimit-*`/`X-Quota-*` headers, free-plan history gate (403
`PLAN_HISTORICAL_LIMIT`), 7D candles returned, 404 for untracked symbols, per-minute 429 enforcement,
usage rows written for billable requests, plan key limit 403, admin surface 403 for non-admins,
webhook signature rejection, revoke → immediate `API_KEY_REVOKED`, first-party `/api/web/overview`
with `marketCap`/`btcDominance` null, health report with dependency detail.

**`market.e2e-spec.ts`** (live Binance) — only Binance is active; OKX/Bybit/Coinbase/Kraken disabled;
capabilities declare no market cap/dominance/global volume; exchange info ingested with exchange-native
symbols; 24h statistics stored as decimals with `providerKey` and a real `sourceTimestamp`, with
`marketCap`/`circulatingSupply` **null**; public coin payload keeps those null and states the provider;
candles satisfy OHLC invariants; candle upserts are idempotent (count unchanged on re-sync);
collection runs recorded with timing; trending computed from Binance-observable inputs; `/api/web/status`
reports freshness honestly.

## Bugs these tests found and that were fixed

1. **Crash on malformed provider data.** `new Decimal('not-a-number')` threw inside
   `MarketValidationService.validateTicker`, which would have aborted a whole ticker batch on one bad
   field. Replaced with a non-throwing `parse()` helper and explicit `malformed_*` reasons.
2. **Registration response omitted roles.** `publicUser()` read `roles` from the freshly created row,
   which Prisma does not include, so a new developer account received `roles: []`. The user is now
   re-read with roles before the response is built.
3. **Ambiguous API key warning.** The one-time-secret message was reworded to state explicitly that the
   key is shown once.

## What is NOT covered (be aware)

- **No browser/E2E UI automation.** Pages were verified by production build + HTTP render + HTML
  assertions on real data; there is no Playwright/Cypress suite, so interactive flows (form submits,
  chart interactions, dialogs) are verified by type-checking and code review, not by automation.
- **Stripe is not integration-tested** against a real account: checkout returns an explicit 503 when
  unconfigured, and webhook signature verification is covered only by the rejection path.
- **Google OAuth** is implemented but not exercised end-to-end (no test Google client in this environment).
- **Email delivery** is exercised with `MAIL_DRIVER=console` only; SMTP transport is untested here.
- **Load/performance testing** (k6/artillery) was not run. Rate-limit and quota correctness is verified
  functionally, not under sustained concurrency.
- **Docker images were not built** in this sandbox (no Docker daemon available). The compose file,
  Dockerfiles and nginx config are written and reviewed but not executed here.
- **Redis failover** behaviour is implemented; only the healthy path was exercised.

## Reproducing

```bash
# databases
createdb cryptopulse && createdb cryptopulse_test     # or use the compose postgres

# unit
npm --workspace @cryptopulse/api run test

# e2e (needs DATABASE_URL_TEST, Redis, and outbound HTTPS to Binance)
npm --workspace @cryptopulse/api run test:e2e
```

The e2e suite prints provider-dependent results; when Binance is unreachable from the host, those
assertions are skipped rather than faked, and the suite still validates auth, keys, quotas and shapes.
