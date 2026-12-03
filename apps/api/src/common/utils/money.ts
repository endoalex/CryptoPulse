import Decimal from 'decimal.js';

/** Formats a decimal string as a display price without losing precision. */
export function formatPrice(value: string | null, quote = 'USDT'): string {
  if (value === null) return '—';
  const d = new Decimal(value);
  const dp = d.abs().lt(1) ? 8 : d.abs().lt(100) ? 4 : 2;
  return `${d.toFixed(dp)} ${quote}`;
}

export function isPositive(value: string | null): boolean {
  return value !== null && new Decimal(value).gt(0);
}
