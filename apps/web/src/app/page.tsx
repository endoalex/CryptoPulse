import Link from 'next/link';
import { ArrowRight, Database, Gauge, LineChart, ShieldCheck } from 'lucide-react';
import { serverApi } from '@/lib/api';
import { formatCompact, formatPrice, timeAgo } from '@/lib/format';
import { Change } from '@/components/change';
import { CoinLogo } from '@/components/coin-logo';
import { LiveTicker } from '@/components/live-ticker';
import { MarketTable } from '@/components/market-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import type { Ticker } from '@/lib/types';

export const dynamic = 'force-dynamic';

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="panel-alt px-4 py-3">
      <p className="text-2xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 tnum text-lg font-semibold text-content">{value}</p>
      {sub && <p className="text-2xs text-muted">{sub}</p>}
    </div>
  );
}

function MiniList({ title, rows, tone }: { title: string; rows: Ticker[]; tone: 'up' | 'down' }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <Badge tone={tone}>{tone === 'up' ? 'gainers' : 'losers'}</Badge>
      </CardHeader>
      <CardBody className="space-y-1 pt-3">
        {rows.length === 0 && <p className="py-6 text-center text-xs text-muted">No data ingested yet.</p>}
        {rows.map((row) => (
          <Link
            key={row.tradingPairId}
            href={`/coins/${row.slug}`}
            className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/[0.04]"
          >
            <CoinLogo symbol={row.symbol} size={22} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-content">{row.symbol}</p>
              <p className="truncate text-2xs text-muted">{row.name}</p>
            </div>
            <div className="text-right">
              <p className="tnum text-xs text-content">{formatPrice(row.price)}</p>
              <Change value={row.priceChangePct24h} className="text-2xs" />
            </div>
          </Link>
        ))}
      </CardBody>
    </Card>
  );
}

export default async function HomePage() {
  const [overview, coins, status] = await Promise.all([
    serverApi.overview(),
    serverApi.coins({ limit: 50 }),
    serverApi.status(),
  ]);

  const btc = overview?.bitcoin ?? null;
  const eth = overview?.ethereum ?? null;

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">Binance Spot · exclusive initial provider</Badge>
            <Badge tone={status?.dataFresh ? 'up' : 'warn'}>
              {status?.dataFresh ? `data fresh · ${timeAgo(new Date(Date.now() - (status?.dataAgeMs ?? 0)).toISOString())}` : 'data delayed'}
            </Badge>
          </div>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-content sm:text-4xl">
            Binance market data, normalized, validated and delivered as an API.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            CryptoPulse collects Binance Spot public market data, validates it, stores it with decimal precision and
            serves it through a versioned REST API and a shared WebSocket gateway. Every response states its provider,
            trading pair, exchange and freshness. Figures Binance does not publish are returned as{' '}
            <code className="rounded bg-white/[0.06] px-1 py-0.5 text-2xs">null</code>, never estimated.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/markets">
              <Button>
                Explore markets <ArrowRight size={15} />
              </Button>
            </Link>
            <Link href="/developers">
              <Button variant="secondary">Read the API docs</Button>
            </Link>
            <Link href="/pricing">
              <Button variant="ghost">Plans &amp; quotas</Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="panel col-span-2 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CoinLogo symbol="BTC" size={30} />
                <div>
                  <p className="text-sm font-medium text-content">Bitcoin</p>
                  <p className="text-2xs text-muted">BTCUSDT · Binance</p>
                </div>
              </div>
              <Change value={btc?.priceChangePct24h} showIcon className="text-sm" />
            </div>
            <p className="mt-3 tnum text-2xl font-semibold text-content">
              {btc ? formatPrice(btc.price) : '—'}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-2xs text-muted">
              <p>24h high <span className="tnum text-content">{btc ? formatPrice(btc.high24h) : '—'}</span></p>
              <p>24h low <span className="tnum text-content">{btc ? formatPrice(btc.low24h) : '—'}</span></p>
            </div>
          </div>
          <StatTile label="Tracked pairs" value={String(overview?.trackedPairs ?? 0)} sub="Binance Spot" />
          <StatTile label="Tracked assets" value={String(overview?.trackedAssets ?? 0)} sub="distinct base assets" />
          <StatTile
            label="Binance USDT volume (24h)"
            value={overview?.binanceQuoteVolume24h ? formatCompact(overview.binanceQuoteVolume24h, 'USDT') : '—'}
            sub="exchange-specific, not global"
          />
          <StatTile
            label="Market cap / dominance"
            value="Unavailable"
            sub="not published by Binance"
          />
        </div>
      </section>

      <LiveTicker symbols={['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']} />

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { icon: Database, title: 'Provider-agnostic core', body: 'Business logic depends on a MarketDataProvider interface. Binance is the only active adapter; OKX, Bybit, Coinbase and Kraken are registered as disabled placeholders and never act as fallbacks.' },
          { icon: ShieldCheck, title: 'Validation before storage', body: 'Every payload passes symbol normalization, schema validation, stale/future timestamp checks, duplicate detection and outlier flagging. Corrupt data is rejected, not rewritten.' },
          { icon: Gauge, title: 'Metered commercial API', body: 'API keys are hashed, quotas are enforced atomically in Redis, usage is persisted per key and per day, and plan limits are read from PostgreSQL — not hardcoded.' },
        ].map((f) => (
          <Card key={f.title}>
            <CardBody>
              <f.icon size={18} className="text-mint-400" />
              <p className="mt-3 text-sm font-medium text-content">{f.title}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{f.body}</p>
            </CardBody>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <MiniList title="Top gainers (24h)" rows={overview?.topGainers ?? []} tone="up" />
        <MiniList title="Top losers (24h)" rows={overview?.topLosers ?? []} tone="down" />
        <Card>
          <CardHeader>
            <CardTitle>Most traded</CardTitle>
            <Badge>by USDT volume</Badge>
          </CardHeader>
          <CardBody className="space-y-1 pt-3">
            {(overview?.mostTraded ?? []).map((row) => (
              <Link
                key={row.tradingPairId}
                href={`/coins/${row.slug}`}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-white/[0.04]"
              >
                <CoinLogo symbol={row.symbol} size={22} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-content">{row.symbol}</p>
                  <p className="text-2xs text-muted">{formatCompact(row.volumeQuote24h, 'USDT')}</p>
                </div>
                <p className="tnum text-xs text-content">{formatPrice(row.price)}</p>
              </Link>
            ))}
            {(overview?.mostTraded ?? []).length === 0 && (
              <p className="py-6 text-center text-xs text-muted">No data ingested yet.</p>
            )}
          </CardBody>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-content">Market overview</h2>
            <p className="text-xs text-muted">
              {coins?.meta.total ?? 0} tracked Binance USDT pairs. 1h change uses sampled snapshots; 7d change uses daily
              candles when available.
            </p>
          </div>
          <Link href="/markets" className="text-xs text-mint-400 hover:underline">
            View all markets
          </Link>
        </div>
        <MarketTable initialLimit={50} />
      </section>

      <section className="panel p-5">
        <div className="flex items-start gap-3">
          <LineChart size={18} className="mt-0.5 shrink-0 text-mint-400" />
          <div className="text-xs leading-relaxed text-muted">
            <p className="font-medium text-content">Data disclosure</p>
            <p className="mt-1">{overview?.disclosure}</p>
            <p className="mt-2">
              CryptoPulse is a market-data platform. It is not a broker, exchange or investment adviser, and nothing here
              is financial advice. Redistribution of market data is subject to the upstream provider&apos;s terms.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
