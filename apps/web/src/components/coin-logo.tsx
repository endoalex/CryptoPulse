'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';

const PALETTE = [
  'from-mint-500/30 to-sky-500/20 text-mint-400',
  'from-sky-500/30 to-indigo-500/20 text-sky-400',
  'from-amber-400/30 to-orange-500/20 text-amber-400',
  'from-fuchsia-500/25 to-purple-500/20 text-fuchsia-400',
  'from-emerald-400/25 to-teal-500/20 text-emerald-400',
];

export function CoinLogo({
  symbol,
  size = 32,
  className,
}: {
  symbol: string;
  size?: number;
  className?: string;
}) {
  const normalizedSymbol = symbol.toLowerCase().trim();
  const [imageFailed, setImageFailed] = useState(false);

  const hash = [...normalizedSymbol].reduce(
    (acc, c) => acc + c.charCodeAt(0),
    0,
  );

  const palette = PALETTE[hash % PALETTE.length];

  const iconUrl = `/crypto/${normalizedSymbol}.svg`;

  if (!imageFailed) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white',
          className,
        )}
        style={{ width: size, height: size }}
      >
        <img
          src={iconUrl}
          alt={`${symbol} logo`}
          width={size}
          height={size}
          className="h-full w-full object-contain"
          onError={() => setImageFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      aria-label={`${symbol} icon`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, size * 0.36),
      }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold tracking-tight',
        palette,
        className,
      )}
    >
      {symbol.slice(0, 4).toUpperCase()}
    </span>
  );
}
