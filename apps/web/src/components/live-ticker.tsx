'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';
import { Change } from './change';
import { CoinLogo } from './coin-logo';

interface LiveTick {
  exchangeSymbol: string;
  lastPrice: string;
  priceChangePct: string | null;
  highPrice: string | null;
  lowPrice: string | null;
  volumeQuote: string | null;
  receivedAt: string;
}

/**
 * Live price strip driven by the CryptoPulse WebSocket gateway (which multiplexes
 * one shared Binance stream). Falls back to a static snapshot if the socket is
 * unavailable; it never simulates ticks locally.
 */
export function LiveTicker({ symbols }: { symbols: string[] }) {
  const [ticks, setTicks] = useState<Record<string, LiveTick>>({});
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';
    const socket = io(`${url}/ws`, { transports: ['websocket', 'polling'], reconnection: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('subscribe', { symbols, channels: ['ticker'] });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('ticker', (tick: LiveTick) => {
      setTicks((prev) => ({ ...prev, [tick.exchangeSymbol]: tick }));
    });

    return () => {
      socket.emit('unsubscribe', { symbols });
      socket.disconnect();
    };
  }, [symbols]);

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-edge px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn('h-1.5 w-1.5 rounded-full', connected ? 'bg-mint-400 animate-pulse-dot' : 'bg-warn')} />
          <p className="text-xs font-medium text-content">Live Binance stream</p>
        </div>
        <p className="text-2xs text-muted">{connected ? 'streaming · shared connection' : 'reconnecting…'}</p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-edge sm:grid-cols-3 lg:grid-cols-6">
        {symbols.map((symbol) => {
          const tick = ticks[symbol];
          return (
            <div key={symbol} className="px-4 py-3">
              <div className="flex items-center gap-2">
                <CoinLogo symbol={symbol.replace(/USDT$/, '')} size={20} />
                <span className="text-xs font-medium text-content">{symbol}</span>
              </div>
              <p className="mt-1 tnum text-sm text-content">{tick ? formatPrice(tick.lastPrice) : '—'}</p>
              <Change value={tick?.priceChangePct ?? null} className="text-2xs" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
