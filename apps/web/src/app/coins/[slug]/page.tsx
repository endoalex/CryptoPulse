import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExternalLink, Info } from 'lucide-react';
import { serverApi } from '@/lib/api';
import { formatCompact, formatDateTime, formatPrice } from '@/lib/format';
import { Change } from '@/components/change';
import { CoinLogo } from '@/components/coin-logo';
import { CoinChartPanel } from '@/components/coin-chart-panel';
import { Freshness } from '@/components/freshness';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const coin = await serverApi.coin(slug);
  if (!coin) return { title: 'Asset not found' };
  return {
    title: `${coin.name} (${coin.symbol}) price`,
    description: `${coin.name} Binance Spot price, 24h statistics and historical candles from CryptoPulse.`,
  };
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-edge/60 py-2 last:border-0">
      <div>
        <p className="text-xs text-muted">{label}</p>
        {hint && <p className="text-2xs text-muted/70">{hint}</p>}
      </div>
      <p className="tnum text-xs font-medium text-content">{value}</p>
    </div>
  );
}

export default async function CoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const coin = await serverApi.coin(slug);
  if (!coin) notFound();

  const primary = coin.primary;
  const history = await serverApi.history(slug, '7D');

  return (
    <div className="space-y-6">
      <nav className="text-2xs text-muted">
        <Link href="/markets" className="hover:text-content">
          Markets
        </Link>{' '}
        / <span className="text-content">{coin.symbol}</span>
      </nav>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <CoinLogo symbol={coin.symbol} size={52} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-content">{coin.name}</h1>
              <span className="text-sm text-muted">{coin.symbol}</span>
              <Badge tone="info">Binance Spot</Badge>
              {coin.isStablecoin && <Badge>stablecoin</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {primary && <p className="tnum text-2xl font-semibold text-content">{formatPrice(primary.price)}</p>}
              {primary && <Change value={primary.priceChangePct24h} showIcon className="text-sm" />}
              {primary && <Freshness freshness={primary.freshness} sourceTimestamp={primary.sourceTimestamp} />}
            </div>
            <p className="mt-1 text-2xs text-muted">
              {primary ? `${primary.exchangeSymbol} · ${primary.exchangeName}` : 'No active Binance market'}
            </p>
          </div>
        </div>
        {coin.websiteUrl && (
          <a
            href={coin.websiteUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1.5 text-xs text-mint-400 hover:underline"
          >
            Official website <ExternalLink size={12} />
          </a>
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardBody>
            <CoinChartPanel slug={coin.slug} initialCandles={history?.candles ?? []} initialInterval={history?.interval ?? '1h'} />
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Market statistics</CardTitle>
              <Badge tone="info">24h</Badge>
            </CardHeader>
            <CardBody className="pt-2">
              <Row label="Last price" value={primary ? formatPrice(primary.price) : '—'} />
              <Row label="24h change" value={primary?.priceChangePct24h ? `${primary.priceChangePct24h}%` : '—'} />
              <Row label="24h high" value={primary ? formatPrice(primary.high24h) : '—'} />
              <Row label="24h low" value={primary ? formatPrice(primary.low24h) : '—'} />
              <Row
                label="24h volume"
                value={primary ? formatCompact(primary.volumeQuote24h, primary.quoteAsset) : '—'}
                hint={`${primary?.volumeBase24h ? formatCompact(primary.volumeBase24h, coin.symbol) : '—'} base`}
              />
              <Row label="Trades (24h)" value={primary?.tradeCount24h?.toLocaleString('en-US') ?? '—'} />
              <Row label="Market cap" value="Unavailable" hint="Binance does not publish market cap" />
              <Row label="Circulating supply" value="Unavailable" hint="not provided by Binance" />
              <Row label="Dominance" value="Unavailable" hint="requires a global data set" />
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Metadata</CardTitle>
              <Badge>{coin.metadataSource ?? 'none'}</Badge>
            </CardHeader>
            <CardBody className="space-y-2 pt-2 text-xs leading-relaxed text-muted">
              {coin.description ? (
                <p>{coin.description}</p>
              ) : (
                <p>
                  No verified description is available for this asset. CryptoPulse only displays curated metadata and
                  never generates coin descriptions.
                </p>
              )}
              <p className="text-2xs text-muted/70">
                Source: {coin.metadataSource === 'curated' ? 'curated, verified project metadata' : 'not available'} · prices
                from {coin.provider}
              </p>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Trading pairs ({coin.tradingPairs.length})</CardTitle>
          <Badge tone="info">exchange-specific</Badge>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                <th className="px-5 py-2.5 text-left font-medium">Pair</th>
                <th className="px-3 py-2.5 text-right font-medium">Price</th>
                <th className="px-3 py-2.5 text-right font-medium">24h</th>
                <th className="px-3 py-2.5 text-right font-medium">Volume</th>
                <th className="px-5 py-2.5 text-right font-medium">Updated (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {coin.tradingPairs.map((pair) => (
                <tr key={pair.tradingPairId} className="border-b border-edge/60">
                  <td className="px-5 py-2.5 text-content">{pair.exchangeSymbol}</td>
                  <td className="tnum px-3 py-2.5 text-right text-content">{formatPrice(pair.price)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <Change value={pair.priceChangePct24h} />
                  </td>
                  <td className="tnum px-3 py-2.5 text-right text-content">
                    {formatCompact(pair.volumeQuote24h, pair.quoteAsset)}
                  </td>
                  <td className="px-5 py-2.5 text-right text-2xs text-muted">{formatDateTime(pair.sourceTimestamp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="panel flex items-start gap-3 p-4">
        <Info size={16} className="mt-0.5 shrink-0 text-mint-400" />
        <p className="text-xs leading-relaxed text-muted">{coin.disclosure}</p>
      </div>
    </div>
  );
}
