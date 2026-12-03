import * as React from 'react';
import { cn } from '@/lib/cn';

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'up' | 'down' | 'warn' | 'info' }) {
  const tones = {
    neutral: 'bg-white/[0.06] text-muted border-edge',
    up: 'bg-mint-500/12 text-mint-400 border-mint-500/25',
    down: 'bg-danger/12 text-danger border-danger/25',
    warn: 'bg-warn/12 text-warn border-warn/25',
    info: 'bg-sky-500/12 text-sky-400 border-sky-500/25',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wide',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
