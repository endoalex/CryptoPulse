'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/client';
import type { Candle } from '@/lib/types';

/** 7-day sparkline built from real Binance hourly candles (no synthetic data). */
export function Sparkline({ pair, width = 120, height = 36 }: { pair: string; width?: number; height?: number }) {
  const { data } = useQuery({
    queryKey: ['sparkline', pair],
    queryFn: () => apiFetch<{ candles: Candle[] }>(`/web/ohlcv/${pair}?interval=1h&limit=168`),
    staleTime: 5 * 60_000,
    retry: 0,
  });

  const candles = data?.candles ?? [];
  if (candles.length < 2) {
    return <div className="text-2xs text-muted">—</div>;
  }
  const closes = candles.map((c) => Number(c.close));
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const points = closes
    .map((v, i) => `${(i / (closes.length - 1)) * width},${height - ((v - min) / span) * (height - 4) - 2}`)
    .join(' ');
  const up = closes[closes.length - 1] >= closes[0];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="overflow-visible">
      <polyline
        points={points}
        fill="none"
        stroke={up ? '#22d3a5' : '#f4576a'}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
    </svg>
  );
}
