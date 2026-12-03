/** Normalizes an asset symbol: uppercase, trimmed, alphanumeric only. */
export function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Builds a URL-safe slug from an asset symbol/name. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Accepts BTC-USDT / BTC/USDT / btcusdt and returns the exchange symbol. */
export function normalizePairInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}
