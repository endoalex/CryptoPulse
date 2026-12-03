'use client';

import { ColorType, createChart, IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Candle } from '@/lib/types';
import { Button } from './ui/button';

type ChartType = 'candles' | 'line';

export function PriceChart({
  candles,
  height = 380,
  showVolume = true,
}: {
  candles: Candle[];
  height?: number;
  showVolume?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const [type, setType] = useState<ChartType>('candles');

  const data = useMemo(
    () =>
      candles.map((c) => ({
        time: Math.floor(new Date(c.openTime).getTime() / 1000) as UTCTimestamp,
        open: Number(c.open),
        high: Number(c.high),
        low: Number(c.low),
        close: Number(c.close),
        volume: Number(c.volumeBase),
      })),
    [candles],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: 'rgba(138,152,176,0.9)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.04)' },
        horzLines: { color: 'rgba(255,255,255,0.04)' },
      },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
      timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: 'rgba(34,211,165,0.4)', labelBackgroundColor: '#12b489' },
        horzLine: { color: 'rgba(34,211,165,0.4)', labelBackgroundColor: '#12b489' },
      },
      autoSize: true,
    });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
      priceSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [height]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (priceSeriesRef.current) {
      chart.removeSeries(priceSeriesRef.current);
      priceSeriesRef.current = null;
    }
    if (volumeSeriesRef.current) {
      chart.removeSeries(volumeSeriesRef.current);
      volumeSeriesRef.current = null;
    }

    if (type === 'candles') {
      const series = chart.addCandlestickSeries({
        upColor: '#22d3a5',
        downColor: '#f4576a',
        borderUpColor: '#22d3a5',
        borderDownColor: '#f4576a',
        wickUpColor: 'rgba(34,211,165,0.7)',
        wickDownColor: 'rgba(244,87,106,0.7)',
        priceLineColor: 'rgba(255,255,255,0.25)',
      });
      series.setData(data);
      priceSeriesRef.current = series;
    } else {
      const series = chart.addLineSeries({
        color: '#22d3a5',
        lineWidth: 2,
        priceLineColor: 'rgba(255,255,255,0.25)',
      });
      series.setData(data.map((d) => ({ time: d.time, value: d.close })));
      priceSeriesRef.current = series;
    }

    if (showVolume) {
      const volume = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volume.setData(
        data.map((d, i) => ({
          time: d.time,
          value: d.volume,
          color: i > 0 && d.close >= data[i - 1].close ? 'rgba(34,211,165,0.35)' : 'rgba(244,87,106,0.3)',
        })),
      );
      volumeSeriesRef.current = volume;
    }

    chart.timeScale().fitContent();
  }, [data, type, showVolume]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex gap-1 rounded-lg border border-edge p-0.5">
          <Button
            variant={type === 'candles' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setType('candles')}
            aria-pressed={type === 'candles'}
          >
            Candles
          </Button>
          <Button
            variant={type === 'line' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setType('line')}
            aria-pressed={type === 'line'}
          >
            Line
          </Button>
        </div>
        <span className="text-2xs text-muted">Scroll to zoom · drag to pan</span>
      </div>
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
}
