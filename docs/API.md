# CryptoPulse API (v1)

Base URL: `https://your-domain.com/api/v1`

Interactive OpenAPI/Swagger: `https://your-domain.com/api/docs` (JSON: `/api/docs-json`).

## Authentication

Every `/api/v1` request needs an API key:

```bash
curl https://your-domain.com/api/v1/prices/BTC -H "X-API-Key: cp_live_xxxxxxxxxxxx_yyyy"
# or
curl https://your-domain.com/api/v1/prices/BTC -H "Authorization: Bearer cp_live_xxxxxxxxxxxx_yyyy"
```

Keys are created in the developer dashboard (`/dashboard/developers`). Only a SHA-256 hash
(salted with a server-side pepper) is stored, so a lost key cannot be recovered.

## Metering headers

| Header | Meaning |
| --- | --- |
| `X-RateLimit-Limit` | requests/minute allowed by the plan |
| `X-RateLimit-Remaining` | requests left in the current minute |
| `X-RateLimit-Reset` | seconds until the minute window resets |
| `X-Quota-Limit` | monthly request allowance |
| `X-Quota-Remaining` | requests left this month |
| `X-Quota-Reset` | ISO timestamp of the quota reset |
| `X-Request-Id` | correlation id, echoed in error payloads |

Failed requests (4xx/5xx) are recorded for analytics but **not** billed against the quota.
Quota is reserved atomically in Redis before the handler runs, so concurrent requests cannot
overshoot the allowance.

## Response envelope

Every payload states its provenance:

```json
{
  "provider": "binance",
  "exchangeSpecific": true,
  "symbol": "BTC",
  "pair": "BTCUSDT",
  "price": "59041.58000000",
  "change24h": "-1.473",
  "high24h": "61000.00000000",
  "low24h": "58463.10000000",
  "volume24hQuote": "1260835222.21800190",
  "sourceTimestamp": "2026-11-30T17:43:20.001Z",
  "freshness": "fresh"
}
```

`price`, `volume`, `open`, `high`, `low`, `close` are **decimal strings** — parse them as
decimals, not floats.

## Endpoints

### Assets & prices

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/coins` | `?page&limit&search&sort&order&quote` — sort: `rank`, `price`, `change24h`, `volume`, `trades` |
| GET | `/coins/:id` | slug (`btc`) or symbol (`BTC`); includes all tracked pairs |
| GET | `/assets` | canonical asset registry, no prices |
| GET | `/prices` | latest price per pair, `?quote=USDT` |
| GET | `/prices/:symbol` | one asset, `?quote=` to change the quote asset |
| GET | `/tickers` | 24h statistics, `?limit=` |
| GET | `/markets` | pairs with price, change, volume, status |
| GET | `/markets/:pair/orderbook` | `?limit=` (PRO) |
| GET | `/markets/:pair/trades` | recent trades (PRO) |
| GET | `/search` | `?q=&limit=` |
| GET | `/trending` | trending assets, Binance-observable inputs only |

### History

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/history/:coin` | `?period=1H\|24H\|7D\|30D\|90D\|1Y\|ALL` (STARTER+, bounded by plan `historicalDays`) |
| GET | `/ohlcv/:symbol` | `?interval=1m\|5m\|15m\|30m\|1h\|4h\|1d\|1w&limit=` (STARTER+) |

### Exchanges

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/exchanges` | directory with aggregate volume |
| GET | `/exchanges/:id` | detail plus tracked pairs |

### Example: candles

```bash
curl "https://your-domain.com/api/v1/ohlcv/BTCUSDT?interval=1h&limit=24" \
  -H "X-API-Key: $CRYPTOPULSE_API_KEY"
```

```json
{
  "symbol": "BTCUSDT",
  "interval": "1h",
  "provider": "binance",
  "candles": [
    {
      "openTime": "2026-11-30T13:00:00.000Z",
      "closeTime": "2026-11-30T13:59:59.999Z",
      "open": "59612.79",
      "high": "59734.02",
      "low": "59119.49",
      "close": "59170.56",
      "volumeBase": "806.36672",
      "volumeQuote": "47930840.0854839",
      "tradeCount": 261475
    }
  ]
}
```

Candles are never interpolated: a gap in history is a gap in the response.

## Errors

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Rate limit exceeded for your plan (10 requests per minute).",
    "requestId": "5c1f...",
    "details": []
  }
}
```

| Code | HTTP | Meaning |
| --- | --- | --- |
| `API_KEY_MISSING` | 401 | no key supplied |
| `INVALID_API_KEY` | 401 | hash does not match |
| `API_KEY_REVOKED` | 401 | key revoked |
| `API_KEY_EXPIRED` | 401 | past `expiresAt` |
| `ACCOUNT_SUSPENDED` | 401 | owning account suspended |
| `RATE_LIMIT_EXCEEDED` | 429 | per-minute limit |
| `QUOTA_EXCEEDED` | 429 | monthly quota exhausted |
| `PLAN_HISTORICAL_LIMIT` | 403 | history depth above plan |
| `PLAN_FEATURE_LOCKED` | 403 | endpoint above plan |
| `NOT_FOUND` | 404 | unknown asset/pair/exchange |
| `BAD_REQUEST` | 400 | validation failed (`details[]`) |
| `SERVICE_UNAVAILABLE` | 503 | upstream down or feature unconfigured |

## WebSocket gateway

```
wss://your-domain.com/socket.io   (Socket.IO v4, path /socket.io)
```

```js
const socket = io('https://your-domain.com', { path: '/socket.io' });
socket.emit('subscribe', { symbols: ['BTCUSDT', 'ETHUSDT'], channels: ['ticker'] });
socket.on('ticker', (tick) => console.log(tick.exchangeSymbol, tick.lastPrice));
```

Anonymous connections may subscribe to 5 streams; connections presenting an API key (PRO+) up to
25. All clients share one upstream Binance connection.

## First-party endpoints (`/api/web`)

Used by the CryptoPulse frontend only: `/overview`, `/coins`, `/coins/:slug`,
`/coins/:slug/history`, `/ohlcv/:symbol`, `/markets`, `/trending`, `/exchanges`,
`/exchanges/:slug`, `/search`, `/status`. These are IP rate-limited and read-only; they are not
part of the commercial contract and may change without a version bump.
