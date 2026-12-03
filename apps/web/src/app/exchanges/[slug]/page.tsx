import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { serverApi } from '@/lib/api';
import { formatCompact, formatPrice } from '@/lib/format';
import { Change } from '@/components/change';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${slug} exchange` };
}

export default async function ExchangePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const exchange = await serverApi.exchange(slug);
  if (!exchange) notFound();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <nav className="text-2xs text-muted">
          <Link href="/exchanges" className="hover:text-content">
            Exchanges
          </Link>{' '}
          / <span className="text-content">{exchange.name}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-content">{exchange.name}</h1>
          <Badge tone="up">{exchange.status}</Badge>
          <Badge tone="info">Spot</Badge>
        </div>
        <p className="text-xs text-muted">
          {exchange.tradingPairs} tracked trading pairs · quote assets {exchange.quoteAssets.join(', ')}
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Trading pairs</CardTitle>
          <Badge>{exchange.pairs.length} shown</Badge>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                <th className="px-5 py-2.5 text-left font-medium">Pair</th>
                <th className="px-3 py-2.5 text-right font-medium">Price</th>
                <th className="px-3 py-2.5 text-right font-medium">24h</th>
                <th className="px-5 py-2.5 text-right font-medium">Volume (24h)</th>
              </tr>
            </thead>
            <tbody>
              {exchange.pairs.map((pair) => (
                <tr key={pair.pair} className="border-b border-edge/60 hover:bg-white/[0.03]">
                  <td className="px-5 py-2.5">
                    <Link href={`/coins/${pair.base.toLowerCase()}`} className="text-content hover:text-mint-400">
                      {pair.pair}
                    </Link>
                  </td>
                  <td className="tnum px-3 py-2.5 text-right text-content">{formatPrice(pair.price)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <Change value={pair.change24h} />
                  </td>
                  <td className="tnum px-5 py-2.5 text-right text-content">{formatCompact(pair.volume24h, pair.quote)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
