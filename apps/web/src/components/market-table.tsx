'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatCompact, formatPrice } from '@/lib/format';
import { useCoins } from '@/lib/hooks';
import { usePreferences } from '@/lib/store';
import { Change } from './change';
import { CoinLogo } from './coin-logo';
import { Freshness } from './freshness';
import { Button } from './ui/button';
import { Input, Select } from './ui/input';
import { TableSkeleton } from './ui/skeleton';

type SortKey = 'rank' | 'price' | 'change24h' | 'volume' | 'trades';

const COLUMNS: Array<{ key: SortKey | null; label: string; className?: string }> = [
  { key: 'rank', label: '#' },
  { key: null, label: 'Asset' },
  { key: 'price', label: 'Price', className: 'text-right' },
  { key: 'change24h', label: '1h', className: 'text-right hidden lg:table-cell' },
  { key: 'change24h', label: '24h', className: 'text-right' },
  { key: 'change24h', label: '7d', className: 'text-right hidden md:table-cell' },
  { key: 'volume', label: 'Volume (24h)', className: 'text-right hidden sm:table-cell' },
  { key: 'trades', label: 'Trades', className: 'text-right hidden xl:table-cell' },
];

export function MarketTable({ initialLimit = 50 }: { initialLimit?: number }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('volume');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(initialLimit);
  const { favorites, toggleFavorite } = usePreferences();

  const { data, isLoading, isError, error, refetch, isFetching } = useCoins({
    page,
    limit,
    search: search || undefined,
    sort,
    order,
  });

  const rows = useMemo(() => data?.data ?? [], [data]);

  const onSort = (key: SortKey) => {
    if (sort === key) setOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
    else {
      setSort(key);
      setOrder('desc');
    }
    setPage(1);
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-edge p-4 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by symbol or name"
            aria-label="Filter market table"
            className="sm:max-w-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-2xs uppercase tracking-wide text-muted" htmlFor="rows">
            Rows
          </label>
          <Select
            id="rows"
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
          >
            {[25, 50, 100, 250].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
          <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>

      {isError && (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-content">Market data unavailable</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            {(error as Error)?.message ?? 'The market service could not be reached.'} Binance public endpoints may be
            temporarily unavailable; CryptoPulse never substitutes fabricated prices.
          </p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      {isLoading && <TableSkeleton rows={10} />}

      {!isLoading && !isError && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                {COLUMNS.map((col) => (
                  <th
                    key={col.label}
                    scope="col"
                    className={cn('whitespace-nowrap px-3 py-2.5 font-medium first:pl-4 last:pr-4', col.className)}
                  >
                    {col.key ? (
                      <button
                        onClick={() => onSort(col.key as SortKey)}
                        className={cn('inline-flex items-center gap-1 hover:text-content', col.className?.includes('text-right') && 'flex-row-reverse')}
                      >
                        {col.label}
                        {sort === col.key ? (
                          order === 'desc' ? (
                            <ArrowDown size={11} />
                          ) : (
                            <ArrowUp size={11} />
                          )
                        ) : null}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2.5" aria-label="Favorite" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length + 1} className="px-4 py-12 text-center text-sm text-muted">
                    No tracked Binance market matches this filter.
                  </td>
                </tr>
              )}
              {rows.map((row) => {
                const isFavorite = favorites.includes(row.symbol);
                return (
                  <tr key={row.tradingPairId} className="group border-b border-edge/60 transition-colors hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 pl-4 text-xs text-muted tnum">{row.rank ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <CoinLogo symbol={row.symbol} size={26} />
                        <div className="min-w-0">
                          <Link href={`/coins/${row.slug}`} className="block truncate font-medium text-content hover:text-mint-400">
                            {row.name}
                          </Link>
                          <span className="text-2xs text-muted">
                            {row.symbol} · {row.exchangeName}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <span className="tnum text-content">{formatPrice(row.price)}</span>
                      <Freshness freshness={row.freshness} sourceTimestamp={row.sourceTimestamp} className="mt-0.5 justify-end" />
                    </td>
                    <td className="hidden px-3 py-2.5 text-right lg:table-cell">
                      <Change value={row.priceChangePct1h} />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Change value={row.priceChangePct24h} showIcon />
                    </td>
                    <td className="hidden px-3 py-2.5 text-right md:table-cell">
                      <Change value={row.priceChangePct7d} />
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 text-right sm:table-cell">
                      <span className="tnum text-content">{formatCompact(row.volumeQuote24h, row.quoteAsset)}</span>
                    </td>
                    <td className="hidden px-3 py-2.5 text-right tnum text-xs text-muted xl:table-cell">
                      {row.tradeCount24h?.toLocaleString('en-US') ?? '—'}
                    </td>
                    <td className="px-2 py-2.5">
                      <button
                        onClick={() => toggleFavorite(row.symbol)}
                        aria-label={isFavorite ? `Remove ${row.symbol} from favorites` : `Add ${row.symbol} to favorites`}
                        aria-pressed={isFavorite}
                        className={cn(
                          'rounded-md p-1.5 transition-colors focus-ring',
                          isFavorite ? 'text-warn' : 'text-muted/50 hover:text-warn',
                        )}
                      >
                        <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <div className="flex flex-col items-center justify-between gap-3 border-t border-edge px-4 py-3 sm:flex-row">
          <p className="text-2xs text-muted">
            Showing {(data.meta.page - 1) * data.meta.limit + 1}–
            {Math.min(data.meta.page * data.meta.limit, data.meta.total)} of {data.meta.total} tracked Binance USDT
            pairs. Market cap and supply are not published by Binance.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={!data.meta.hasPrev} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={14} /> Prev
            </Button>
            <span className="text-2xs text-muted tnum">
              {data.meta.page} / {data.meta.totalPages}
            </span>
            <Button variant="secondary" size="sm" disabled={!data.meta.hasNext} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
