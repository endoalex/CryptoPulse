import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';

export function Freshness({
  freshness,
  sourceTimestamp,
  className,
}: {
  freshness: 'fresh' | 'stale' | 'unknown';
  sourceTimestamp: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-2xs text-muted',
        className,
      )}
      title={`Binance source timestamp: ${sourceTimestamp}`}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          freshness === 'fresh' && 'bg-mint-400 animate-pulse-dot',
          freshness === 'stale' && 'bg-warn',
          freshness === 'unknown' && 'bg-muted',
        )}
      />
      {freshness === 'fresh' ? `live · ${timeAgo(sourceTimestamp)}` : freshness === 'stale' ? 'stale' : 'unknown'}
    </span>
  );
}
