import type { Candle, CoinDetail, ExchangeSummary, Overview, Paginated, Ticker } from './types';

/**
 * Server-side data access for React Server Components.
 * Talks to the CryptoPulse API through the same-origin /api proxy.
 */
const BASE = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';

async function get<T>(path: string, revalidateSeconds = 20): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}/api${path}`, {
      next: { revalidate: revalidateSeconds },
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export const serverApi = {
  overview: () => get<Overview>('/web/overview', 15),
  coins: (params: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return get<Paginated<Ticker>>(`/web/coins${qs ? `?${qs}` : ''}`, 15);
  },
  coin: (slug: string) => get<CoinDetail>(`/web/coins/${slug}`, 25),
  history: (slug: string, period: string) =>
    get<{ candles: Candle[]; interval: string; provider: string }>(`/web/coins/${slug}/history?period=${period}`, 30),
  exchanges: () => get<ExchangeSummary[]>('/web/exchanges', 60),
  exchange: (slug: string) =>
    get<{
      slug: string;
      name: string;
      status: string;
      tradingPairs: number;
      quoteAssets: string[];
      pairs: Array<{ pair: string; base: string; quote: string; price: string; change24h: string | null; volume24h: string | null; status: string }>;
    }>(`/web/exchanges/${slug}`, 30),
  status: () =>
    get<{
      provider: string;
      status: string;
      restOk: boolean;
      wsConnected: boolean;
      latencyMs: number | null;
      dataAgeMs: number | null;
      dataFresh: boolean;
    }>('/web/status', 10),
};
