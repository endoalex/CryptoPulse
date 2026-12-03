# CryptoPulse

Cryptocurrency market-data platform and commercial market-data API.

**Initial (and only) market-data provider: Binance Spot public endpoints.** No CoinGecko,
no aggregators, no fallback venue. Binance is the sole source of every price, candle and
volume figure the platform serves.

---

## What this is

CryptoPulse ingests Binance Spot public market data, normalizes and validates it, stores it
with decimal precision, and serves it through:

- a **Next.js web application** (market dashboard, asset pages with charts, exchanges, developer portal, dashboards, admin),
- a **versioned commercial REST API** at `/api/v1` with API keys, per-minute rate limits, monthly quotas and plan gating,
- a **shared WebSocket gateway** that multiplexes a single Binance stream to every client.

The frontend never talks to Binance. Collection runs in background workers, never on page requests.

## Honesty constraints baked into the product

| Rule | Where it is enforced |
| --- | --- |
| Binance data is exchange-specific, never a "global" price | `market.types.ts`, every API response carries `exchangeSpecific: true` + `provider` |
| Market cap, circulating supply, dominance, global volume are **not** published by Binance | columns exist but are always `null`; UI renders "Unavailable" |
| Missing data is never zero, never interpolated | `market-validation.service.ts` rejects invalid payloads; candles are never synthesized |
| Provider secrets and API keys are never logged or stored in plaintext | `api-key.util.ts` (SHA-256 + pepper), `api-key.guard.ts` |
| Unimplemented providers stay disabled | `disabled-providers.ts`, `ProviderSource.isActive = false` |

## Repository layout

```
cryptopulse/
├── apps/
│   ├── api/                     NestJS backend
│   │   ├── prisma/
│   │   │   ├── schema.prisma    37 models, decimal money columns, indexes
│   │   │   ├── migrations/      committed SQL migrations (migrate deploy)
│   │   │   ├── data/            curated non-market asset metadata
│   │   │   └── seed.ts          roles, permissions, plans, provider sources, admin
│   │   ├── src/
│   │   │   ├── common/          prisma, redis, config, guards, filters, utils
│   │   │   └── modules/
│   │   │       ├── providers/   MarketDataProvider interface + Binance adapter
│   │   │       ├── market/      normalization, validation, ingestion, queries, cache
│   │   │       ├── realtime/    shared Binance stream + socket.io gateway
│   │   │       ├── public-api/  /api/v1 (keyed) + /api/web (first-party)
│   │   │       ├── auth/ users/ api-keys/ plans/ usage/ billing/ admin/ health/
│   │   │       └── queues/      BullMQ producers + schedules
│   │   ├── test/                e2e suites (real Postgres, Redis, live Binance)
│   │   ├── main.ts              HTTP bootstrap (Swagger at /api/docs)
│   │   └── worker.ts            collection worker + graceful shutdown
│   └── web/                     Next.js 15 App Router frontend
│       └── src/
│           ├── app/             routes: /, /markets, /coins/[slug], /exchanges,
│           │                    /developers, /pricing, /dashboard/*, /admin, /auth pages
│           ├── components/      design system, market table, charts, live stream
│           └── lib/             server/client API, formatting, stores, hooks
├── docs/                        architecture, API, deployment, security, compliance, report
├── infra/                       docker images, nginx, postgres, redis configs
└── docker-compose.yml
```

## Quickstart (local)

Requirements: Node 20.11+, PostgreSQL 15+, Redis 7+.

```bash
# 1. install
npm install

# 2. configure
cp .env.example .env
cp .env.example apps/api/.env
#   edit DATABASE_URL / REDIS_URL / JWT secrets / API_KEY_PEPPER

# 3. database
cd apps/api
npx prisma migrate deploy      # applies committed migrations
npx prisma generate
npx ts-node --transpile-only prisma/seed.ts   # roles, plans, provider rows, admin

# 4. run (three processes)
cd ../..
npm run dev:api                # http://localhost:4000/api  (docs: /api/docs)
npm run dev:web                # http://localhost:3000
npm run start:worker           # collection worker (BullMQ)
```

First data: the scheduler enqueues `sync-exchange-info` and `sync-tickers` automatically.
To ingest immediately, sign in as the seeded admin and call:

```bash
curl -X POST localhost:4000/api/market/sync/exchange-info -H "Authorization: Bearer $TOKEN"
curl -X POST localhost:4000/api/market/sync/tickers       -H "Authorization: Bearer $TOKEN"
curl -X POST localhost:4000/api/market/sync/trending      -H "Authorization: Bearer $TOKEN"
```

## Tests

```bash
npm --workspace @cryptopulse/api run test       # unit (28 tests)
npm --workspace @cryptopulse/api run test:e2e   # e2e (37 tests, real DB/Redis/Binance)
```

The e2e suite provisions its own database (`DATABASE_URL_TEST`), applies migrations and
seeds it. Provider-dependent assertions run against live Binance public endpoints.

## Production

```bash
cp .env.example .env    # fill every secret
docker compose build
docker compose up -d
docker compose exec api npx prisma migrate deploy
docker compose exec api node -e "require('child_process').execSync('npx ts-node --transpile-only prisma/seed.ts',{stdio:'inherit'})"
```

PostgreSQL and Redis are attached to an `internal: true` network and are never published.
See `docs/DEPLOYMENT.md` for TLS, backups, rollback and scaling.

## Documentation

| Document | Contents |
| --- | --- |
| `docs/ARCHITECTURE.md` | Modules, data flow, ingestion, caching, scaling |
| `docs/API.md` | Every `/api/v1` endpoint, auth, limits, error codes |
| `docs/DEPLOYMENT.md` | VPS/cloud deployment, TLS, backups, rollback, runbook |
| `docs/SECURITY.md` | Threat model and implemented controls |
| `docs/COMPLIANCE.md` | Binance terms, redistribution, ToS/privacy checklist |
| `docs/TESTING.md` | What is tested, how to run it, what is not covered |
| `docs/FINAL_REPORT.md` | Delivery report with honest per-feature status |

## Legal

CryptoPulse is a data platform, not a broker, exchange or investment adviser. Nothing in
this repository or the running product is financial advice. Redistributing Binance market
data commercially requires a review of Binance's terms; see `docs/COMPLIANCE.md`. The
`docs/COMPLIANCE.md` checklist is **not** a substitute for legal advice.
