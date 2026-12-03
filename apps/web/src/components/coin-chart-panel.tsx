'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { apiFetch } from '@/lib/client';
import type { Candle } from '@/lib/types';
import { PriceChart } from './price-chart';

const PERIODS = ['1H', '24H', '7D', '30D', '90D', '1Y', 'ALL'] as const;

export function CoinChartPanel({
  slug,
  initialCandles,
  initialInterval,
}: {
  slug: string;
  initialCandles: Candle[];
  initialInterval: string;
}) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>('7D');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['history', slug, period],
    queryFn: () =>
      apiFetch<{ candles: Candle[]; interval: string; provider: string }>(`/web/coins/${slug}/history?period=${period}`),
    enabled: period !== '7D',
    staleTime: 60_000,
  });

  const candles = period === '7D' ? initialCandles : data?.candles ?? [];
  const activeInterval = period === '7D' ? initialInterval : data?.interval ?? '1h';

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={cn(
                'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors focus-ring',
                period === p ? 'bg-mint-500/15 text-mint-400' : 'text-muted hover:bg-white/[0.05] hover:text-content',
              )}
              aria-pressed={period === p}
            >
              {p}
            </button>
          ))}
        </div>
        <span className="text-2xs text-muted">
          {activeInterval} candles · {candles.length} points · Binance
        </span>
      </div>

      {isLoading && <div className="skeleton h-[380px] w-full" />}
      {isError && (
        <div className="flex h-[380px] items-center justify-center px-6 text-center text-xs text-muted">
          Historical candles are unavailable for this period. CryptoPulse never interpolates missing candles.
        </div>
      )}
      {!isLoading && !isError && candles.length === 0 && (
        <div className="flex h-[380px] items-center justify-center text-xs text-muted">
          No historical data has been collected for this market yet.
        </div>
      )}
      {!isLoading && !isError && candles.length > 0 && <PriceChart candles={candles} />}
    </div>
  );
}
