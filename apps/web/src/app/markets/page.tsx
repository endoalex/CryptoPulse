import type { Metadata } from 'next';
import { serverApi } from '@/lib/api';
import { MarketTable } from '@/components/market-table';
import { Badge } from '@/components/ui/badge';
import { formatCompact } from '@/lib/format';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Markets',
  description: 'Browse Binance Spot trading pairs tracked by CryptoPulse with validated prices, 24h statistics and volume.',
};

export default async function MarketsPage() {
  const [coins, status] = await Promise.all([serverApi.coins({ limit: 25 }), serverApi.status()]);
  const totalVolume = (coins?.data ?? []).reduce((acc, c) => acc + Number(c.volumeQuote24h ?? 0), 0);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-content">Markets</h1>
          <Badge tone="info">Binance Spot</Badge>
          <Badge tone={status?.dataFresh ? 'up' : 'warn'}>{status?.dataFresh ? 'live' : 'delayed'}</Badge>
        </div>
        <p className="max-w-3xl text-sm text-muted">
          Every row is a Binance Spot trading pair. Prices are exchange-specific and are not a global or
          volume-weighted cross-venue price. Search, sort, paginate and star assets; favorites are stored in your
          browser profile.
        </p>
        <p className="text-xs text-muted">
          {coins?.meta.total ?? 0} tracked pairs · top 25 pairs represent {formatCompact(totalVolume, 'USDT')} of 24h
          quote volume
        </p>
      </header>
      <MarketTable initialLimit={50} />
    </div>
  );
}
