import type { Metadata } from 'next';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import { CodeTabs } from '@/components/code-tabs';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'API documentation',
  description: 'CryptoPulse market-data API: authentication, endpoints, rate limits, quotas and error reference.',
};

const ENDPOINTS: Array<{ method: string; path: string; desc: string; plan?: string }> = [
  { method: 'GET', path: '/api/v1/coins', desc: 'Paginated assets with Binance 24h statistics. Supports search, sort, order, quote, page, limit.' },
  { method: 'GET', path: '/api/v1/coins/:id', desc: 'Asset detail by slug or symbol, including all tracked trading pairs.' },
  { method: 'GET', path: '/api/v1/assets', desc: 'Canonical asset registry without prices.' },
  { method: 'GET', path: '/api/v1/prices', desc: 'Latest price for every tracked pair in a quote asset.' },
  { method: 'GET', path: '/api/v1/prices/:symbol', desc: 'Latest price for one asset (USDT by default, override with ?quote=).' },
  { method: 'GET', path: '/api/v1/tickers', desc: 'Full 24h ticker statistics, optionally limited.' },
  { method: 'GET', path: '/api/v1/markets', desc: 'Trading pairs with price, 24h change, volume and status.' },
  { method: 'GET', path: '/api/v1/markets/:pair/orderbook', desc: 'Order book snapshot from Binance.', plan: 'PRO' },
  { method: 'GET', path: '/api/v1/markets/:pair/trades', desc: 'Recent trades ingestion for a pair.', plan: 'PRO' },
  { method: 'GET', path: '/api/v1/trending', desc: 'Trending assets using the documented Binance-only methodology.' },
  { method: 'GET', path: '/api/v1/history/:coin', desc: 'Historical candles for an asset. ?period=1H|24H|7D|30D|90D|1Y|ALL.', plan: 'STARTER' },
  { method: 'GET', path: '/api/v1/ohlcv/:symbol', desc: 'OHLCV candles. ?interval=1m|5m|15m|30m|1h|4h|1d|1w&limit=.', plan: 'STARTER' },
  { method: 'GET', path: '/api/v1/exchanges', desc: 'Exchange directory with aggregate volume.' },
  { method: 'GET', path: '/api/v1/exchanges/:id', desc: 'Exchange detail with its trading pairs.' },
  { method: 'GET', path: '/api/v1/search', desc: 'Search tracked assets by symbol or name. ?q=&limit=' },
];

const ERRORS = [
  ['API_KEY_MISSING', '401', 'No API key supplied. Use X-API-Key or Authorization: Bearer.'],
  ['INVALID_API_KEY', '401', 'Key hash does not match any stored key.'],
  ['API_KEY_REVOKED', '401', 'Key was revoked from the developer dashboard.'],
  ['API_KEY_EXPIRED', '401', 'Key expiry timestamp has passed.'],
  ['ACCOUNT_SUSPENDED', '401', 'The account that owns the key is suspended.'],
  ['RATE_LIMIT_EXCEEDED', '429', 'Per-minute request limit for the plan was exceeded. Retry after the X-RateLimit-Reset window.'],
  ['QUOTA_EXCEEDED', '429', 'Monthly quota exhausted. Resets at X-Quota-Reset.'],
  ['PLAN_HISTORICAL_LIMIT', '403', 'Requested history depth exceeds the plan allowance.'],
  ['PLAN_FEATURE_LOCKED', '403', 'Endpoint requires a higher plan tier.'],
  ['NOT_FOUND', '404', 'Unknown asset, pair or exchange.'],
  ['BAD_REQUEST', '400', 'Validation failed. details[] lists the field errors.'],
  ['SERVICE_UNAVAILABLE', '503', 'Upstream provider unavailable or feature not configured (e.g. payments).'],
];

export default async function DevelopersPage() {
  const status = await serverApi.status();

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-content">CryptoPulse API</h1>
          <Badge tone="info">v1</Badge>
          <Badge tone={status?.dataFresh ? 'up' : 'warn'}>{status?.dataFresh ? 'provider healthy' : 'provider degraded'}</Badge>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-muted">
          A versioned REST API over Binance Spot public market data. Responses are normalized, validated and
          timestamped, with decimal strings for every financial value. Market cap, circulating supply and dominance are
          returned as <code className="rounded bg-white/[0.06] px-1">null</code> because Binance does not publish them.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/register">
            <Button>Create an account</Button>
          </Link>
          <Link href="/api/docs" target="_blank">
            <Button variant="secondary">OpenAPI / Swagger</Button>
          </Link>
          <Link href="/pricing">
            <Button variant="ghost">Compare plans</Button>
          </Link>
        </div>
      </header>

      <section id="quickstart" className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>1 · Authenticate</CardTitle>
            <Badge>required</Badge>
          </CardHeader>
          <CardBody className="space-y-2 text-xs leading-relaxed text-muted">
            <p>Send your key in the <code className="rounded bg-white/[0.06] px-1">X-API-Key</code> header (or as a bearer token). Keys are generated in the developer dashboard and shown once.</p>
            <p>Keys are stored as SHA-256 hashes with a server-side pepper. CryptoPulse cannot recover a lost key; revoke it and issue a new one.</p>
            <p className="text-2xs text-muted/70">Base URL: <code className="rounded bg-white/[0.06] px-1">https://your-domain.com/api/v1</code></p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>2 · Rate limits &amp; quotas</CardTitle>
            <Badge tone="warn">metered</Badge>
          </CardHeader>
          <CardBody className="space-y-2 text-xs leading-relaxed text-muted">
            <p>Every response carries <code className="rounded bg-white/[0.06] px-1">X-RateLimit-*</code> and <code className="rounded bg-white/[0.06] px-1">X-Quota-*</code> headers.</p>
            <p>Quota is reserved atomically in Redis before the request runs, so concurrent requests cannot overshoot the monthly allowance.</p>
            <p>Failed requests (4xx/5xx) are recorded but <strong className="text-content">not billed</strong> against your quota.</p>
          </CardBody>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-content">Code examples</h2>
        <CodeTabs />
      </section>

      <section id="endpoints" className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-content">Endpoints</h2>
        <div className="panel overflow-hidden">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                <th className="px-4 py-2.5 text-left font-medium">Method</th>
                <th className="px-3 py-2.5 text-left font-medium">Path</th>
                <th className="px-3 py-2.5 text-left font-medium">Description</th>
                <th className="px-4 py-2.5 text-right font-medium">Minimum plan</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((e) => (
                <tr key={e.path} className="border-b border-edge/60">
                  <td className="px-4 py-2.5">
                    <Badge tone="info">{e.method}</Badge>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-content">{e.path}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{e.desc}</td>
                  <td className="px-4 py-2.5 text-right text-2xs text-muted">{e.plan ?? 'FREE'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="errors" className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Error reference</CardTitle>
            <Badge>standardized</Badge>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                  <th className="px-4 py-2 text-left font-medium">Code</th>
                  <th className="px-2 py-2 text-left font-medium">HTTP</th>
                  <th className="px-4 py-2 text-left font-medium">Meaning</th>
                </tr>
              </thead>
              <tbody>
                {ERRORS.map(([code, http, meaning]) => (
                  <tr key={code} className="border-b border-edge/60">
                    <td className="px-4 py-2 font-mono text-2xs text-content">{code}</td>
                    <td className="px-2 py-2 tnum text-2xs text-muted">{http}</td>
                    <td className="px-4 py-2 text-2xs text-muted">{meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Data limitations</CardTitle>
            <Badge tone="warn">disclosure</Badge>
          </CardHeader>
          <CardBody className="space-y-2 text-xs leading-relaxed text-muted">
            <p><strong className="text-content">Exchange-specific.</strong> Every price is a Binance Spot price for a specific pair, not a global or volume-weighted cross-exchange price.</p>
            <p><strong className="text-content">No market cap, supply or dominance.</strong> Binance does not publish these, so CryptoPulse returns null rather than estimating.</p>
            <p><strong className="text-content">Latency.</strong> REST snapshots are refreshed on a collection schedule; the WebSocket gateway streams Binance pushes in near real time.</p>
            <p><strong className="text-content">No fabricated candles.</strong> Missing history is reported as absent. Candles are never interpolated or zero-filled.</p>
            <p><strong className="text-content">Status.</strong> Provider status: <span className="text-content">{status?.status ?? 'unknown'}</span> · REST latency {status?.latencyMs ?? '—'}ms · stream {status?.wsConnected ? 'connected' : 'disconnected'}.</p>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
