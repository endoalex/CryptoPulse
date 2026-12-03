# Architecture

## Shape

A **modular monolith** with two deployables that share one codebase and one Prisma schema:

- `apps/api` — HTTP API (NestJS), Socket.IO gateway, BullMQ producers.
- `apps/api/src/worker.ts` — the same application graph booted as a context, running BullMQ consumers only.
- `apps/web` — Next.js 15 frontend (server components + client islands).

Splitting ingestion from serving is the only hard boundary: request latency is never coupled to
collection throughput. No microservices, no message bus beyond Redis/BullMQ.

## Request path

```
Browser ──► Next.js (SSR) ──► /api/web/*        first-party, IP rate-limited, read-only
Browser ──► Next.js proxy ──► /api/auth, /api/users, /api/developer, /api/billing
API client ────────────────► /api/v1/*          X-API-Key, plan-gated, metered
```

`next.config.js` rewrites `/api/:path*` to the backend, so the browser talks to one origin and
httpOnly session cookies apply. `NEXT_PUBLIC_WS_URL` points the Socket.IO client at the gateway
(WebSocket upgrade is proxied by nginx).

## Ingestion path

```
Binance REST / WebSocket
        ↓
BinanceProvider       adapter: retries, backoff, timeouts, 429/418/451 handling, weight tracking
        ↓
SymbolNormalizer      exchange symbol ≠ asset identity
        ↓
MarketValidationService  schema, NaN, high<low, negative volume, future/stale timestamps,
                         duplicates, outlier flagging
        ↓
MarketIngestionService   Prisma upserts, decimal conversion, collection-run accounting
        ↓
PostgreSQL (authoritative) + Redis (latest-ticker cache, derived view cache)
        ↓
MarketQueryService → REST controllers / gateway
```

### One row per pair for 24h statistics

`MarketStatistic` holds the current 24h window per trading pair (`@@unique(tradingPairId)`),
upserted each collection cycle. Time series live where they belong:

- `PriceSnapshot` — minute-level samples for the top N pairs by quote volume (drives 1h change),
- `OHLCVCandle` — real candles from `/api/v3/klines` (`@@unique(tradingPairId, interval, openTime)`),
- `RecentTrade` / `OrderBookSnapshot` — on demand, bounded, retention-managed.

Current market state stays O(1) per pair instead of scanning an append-only log.

## Provider abstraction

`MarketDataProvider` declares `getExchangeInfo`, `getTickers`, `getTicker`,
`getHistoricalCandles`, `getOrderBook`, `getRecentTrades`, `ping`, plus `capabilities`.

`BinanceProvider` is the only enabled implementation. OKX, Bybit, Coinbase and Kraken extend
`DisabledProvider`: every method throws, they are stored with `isActive = false`, and
`ProviderRegistry` never selects them as a fallback. Adding a venue is one class plus one row.

Capabilities are explicit: `marketCap: false`, `circulatingSupply: false`, `globalVolume: false`,
`dominance: false`. Business logic reads these flags instead of assuming.

## Caching

Redis keys are versioned (`cp:v1:*`) with per-view TTLs (10s–120s). Each ingestion cycle
invalidates derived views (`overview`, `trending`, `exchanges`). If Redis is unavailable,
`RedisService` degrades to an in-process map, logs once, and `/api/health` reports
`redis.fallbackActive = true`; the API keeps serving from PostgreSQL instead of failing.

## Realtime

`BinanceStreamService` owns **one** Binance WebSocket connection (combined streams) with
reference-counted subscriptions, exponential-backoff reconnects, a silence watchdog and
subscription replay after reconnect. `MarketGateway` exposes `/ws` (Socket.IO), joins
`pair:<SYMBOL>` rooms, enforces per-connection subscription limits and fans out normalized
ticks. One visitor never causes one upstream connection.

## Queues

BullMQ with one queue per workload: `market`, `snapshots`, `analytics`, `maintenance`, `billing`.
Repeatable jobs use stable `jobId`s so overlapping enqueues dedupe. Policy: 4 attempts,
exponential backoff from 2s, completed jobs trimmed after 1h/500, failed jobs retained 7 days
(inspectable via `/api/admin/infrastructure`). Workers drain on SIGTERM/SIGINT.

| Job | Cadence |
| --- | --- |
| `sync-tickers` | 30s |
| `snapshot-prices` | 60s |
| `provider-health-check` | 60s |
| `compute-trending` | 5 min |
| `aggregate-usage` | 10 min |
| `sync-exchange-info` | 6 h |
| `expire-subscriptions` | 1 h |
| `cleanup-retention` | 24 h |

## Financial precision

- PostgreSQL `NUMERIC(30,12)` / `NUMERIC(38,12)` for prices and volumes.
- Prisma `Decimal` end to end; `decimal.js` for arithmetic (percent change, aggregation).
- API responses serialize decimals as **strings** — never JSON numbers, never floats.
- Timestamps are stored in UTC and echoed as ISO-8601; the UI labels them UTC.

## Scaling notes

- The API is stateless (JWT + Redis) and scales horizontally behind nginx.
- Ingestion scales by adding worker replicas with `RUN_SCHEDULER=false` on all but one.
- Quota and rate-limit counters are Redis-atomic and hold across API replicas.
- `PriceSnapshot` and `OHLCVCandle` are the partitioning candidates at high volume; their
  indexes already lead with `tradingPairId` (see `docs/DEPLOYMENT.md`).
