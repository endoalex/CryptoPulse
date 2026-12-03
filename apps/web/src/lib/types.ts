export interface Ticker {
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
  marketCap: null;
  circulatingSupply: null;
  rank: number | null;
  provider: string;
  sourceTimestamp: string;
  ingestedAt: string;
  freshness: 'fresh' | 'stale' | 'unknown';
  isExchangeSpecific: true;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export interface Candle {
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

export interface Overview {
  available: boolean;
  reason?: string;
  provider: string;
  exchangeSpecific?: boolean;
  trackedPairs?: number;
  trackedAssets?: number;
  binanceQuoteVolume24h?: string;
  volumeCurrency?: string;
  marketCap: null;
  btcDominance: null;
  ethDominance: null;
  globalVolume: null;
  bitcoin?: Ticker | null;
  ethereum?: Ticker | null;
  topGainers?: Ticker[];
  topLosers?: Ticker[];
  mostTraded?: Ticker[];
  lastUpdated?: string;
  disclosure?: string;
}

export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string | null;
  websiteUrl: string | null;
  metadataSource: string | null;
  isStablecoin: boolean;
  marketCap: null;
  circulatingSupply: null;
  dominance: null;
  primary: Ticker | null;
  tradingPairs: Ticker[];
  provider: string;
  disclosure: string;
}

export interface ExchangeSummary {
  id: string;
  slug: string;
  name: string;
  status: string;
  country: string | null;
  websiteUrl: string | null;
  isEnabled: boolean;
  providerKey: string | null;
  tradingPairs: number;
  baseAssets: number;
  quoteAssets: string[];
  volume24hQuote: string;
  volumeCurrency: string;
  dataProvenance: string;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  status: string;
  isDeveloper: boolean;
  roles: string[];
}
