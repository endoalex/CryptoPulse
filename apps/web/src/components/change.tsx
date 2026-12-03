import { cn } from '@/lib/cn';
import { formatPct, toneForChange } from '@/lib/format';

export function Change({
  value,
  className,
  showIcon = false,
}: {
  value: string | number | null | undefined;
  className?: string;
  showIcon?: boolean;
}) {
  const tone = toneForChange(value);
  if (value === null || value === undefined) {
    return (
      <span className={cn('tnum text-muted', className)} title="Not available for this market">
        —
      </span>
    );
  }
  return (
    <span
      className={cn(
        'tnum inline-flex items-center gap-1 font-medium',
        tone === 'up' && 'text-mint-400',
        tone === 'down' && 'text-danger',
        tone === 'flat' && 'text-muted',
        className,
      )}
    >
      {showIcon && <span aria-hidden>{tone === 'up' ? '▲' : tone === 'down' ? '▼' : '•'}</span>}
      {formatPct(value)}
    </span>
  );
}
