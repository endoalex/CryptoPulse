import { CandleIntervalKey } from '../providers/market-data-provider.interface';

/** Canonical, provider-normalized ticker used across the API surface. */
export interface NormalizedTicker {
  assetId: string;
  symbol: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  tradingPairId: string;
  exchangeSlug: string;
  exchangeName: string;
  exchangeSymbol: string;
  baseAsset: string;
  quoteAsset: string;
  price: string;
  priceChange24h: string | null;
  priceChangePct24h: string | null;
  priceChangePct1h: string | null;
  priceChangePct7d: string | null;
  high24h: string | null;
  low24h: string | null;
  open24h: string | null;
  weightedAvgPrice: string | null;
  volumeBase24h: string | null;
  volumeQuote24h: string | null;
  tradeCount24h: number | null;
  /** Binance does not supply these. Always null — never 0, never estimated. */
  marketCap: null;
  circulatingSupply: null;
  rank: number | null;
  provider: string;
  sourceTimestamp: string;
  ingestedAt: string;
  freshness: 'fresh' | 'stale' | 'unknown';
  isExchangeSpecific: true;
}

export interface NormalizedCandle {
  openTime: string;
  closeTime: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volumeBase: string;
  volumeQuote: string;
  tradeCount: number | null;
}

export const SUPPORTED_INTERVALS: CandleIntervalKey[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

export const PERIOD_TO_INTERVAL: Record<string, CandleIntervalKey> = {
  '1H': '1m',
  '24H': '15m',
  '7D': '1h',
  '30D': '4h',
  '90D': '1d',
  '1Y': '1d',
  ALL: '1w',
};

export const PERIOD_TO_LIMIT: Record<string, number> = {
  '1H': 60,
  '24H': 96,
  '7D': 168,
  '30D': 180,
  '90D': 90,
  '1Y': 365,
  ALL: 500,
};
