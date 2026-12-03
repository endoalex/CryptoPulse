import type { Metadata } from 'next';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { formatCompact } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody } from '@/components/ui/card';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Exchanges', description: 'Exchanges tracked by CryptoPulse.' };

export default async function ExchangesPage() {
  const exchanges = (await serverApi.exchanges()) ?? [];

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-content">Exchanges</h1>
        <p className="max-w-3xl text-sm text-muted">
          CryptoPulse currently ingests one venue: Binance Spot. The schema and provider interface are multi-exchange
          ready, but additional venues stay disabled until an adapter is implemented and explicitly configured. No venue
          is ever used as an automatic fallback.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {exchanges.map((exchange) => (
          <Card key={exchange.id}>
            <CardBody className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-content">{exchange.name}</h2>
                    <Badge tone={exchange.isEnabled ? 'up' : 'neutral'}>{exchange.isEnabled ? 'active' : 'disabled'}</Badge>
                  </div>
                  <p className="mt-0.5 text-2xs text-muted">{exchange.dataProvenance}</p>
                </div>
                <Link href={`/exchanges/${exchange.slug}`} className="text-2xs text-mint-400 hover:underline">
                  Details
                </Link>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-2xs">
                <div>
                  <dt className="text-muted">Pairs</dt>
                  <dd className="tnum text-content">{exchange.tradingPairs}</dd>
                </div>
                <div>
                  <dt className="text-muted">Base assets</dt>
                  <dd className="tnum text-content">{exchange.baseAssets}</dd>
                </div>
                <div>
                  <dt className="text-muted">24h volume</dt>
                  <dd className="tnum text-content">{formatCompact(exchange.volume24hQuote, exchange.volumeCurrency)}</dd>
                </div>
              </dl>
              <p className="text-2xs text-muted">Quote assets: {exchange.quoteAssets.join(', ') || '—'}</p>
            </CardBody>
          </Card>
        ))}
        {exchanges.length === 0 && <p className="text-sm text-muted">No exchange has been configured yet.</p>}
      </div>
    </div>
  );
}
