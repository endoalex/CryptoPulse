/**
 * Provider-agnostic market data contract.
 *
 * Every concrete adapter (Binance today; OKX/Bybit/Coinbase/Kraken later) must
 * implement this interface so that business logic never depends on a provider's
 * wire format. Adapters return *raw provider domain objects*; normalization into
 * CryptoPulse canonical types happens in the market-data layer.
 */

export interface ProviderCapabilities {
  /** Provider exposes market capitalisation. Binance does not -> false. */
  marketCap: boolean;
  circulatingSupply: boolean;
  globalVolume: boolean;
  dominance: boolean;
  ohlcv: boolean;
  orderBook: boolean;
  recentTrades: boolean;
  websocket: boolean;
}

export interface ProviderExchangeInfo {
  providerKey: string;
  exchangeName: string;
  serverTime: Date;
  symbols: ProviderSymbol[];
}

export interface ProviderSymbol {
  exchangeSymbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
  spotTradingAllowed: boolean;
  pricePrecision: number;
  quantityPrecision: number;
  minNotional: string | null;
  tickSize: string | null;
  stepSize: string | null;
}

export interface ProviderTicker {
  exchangeSymbol: string;
  lastPrice: string;
  priceChange: string | null;
  priceChangePct: string | null;
  openPrice: string | null;
  highPrice: string | null;
  lowPrice: string | null;
  volumeBase: string | null;
  volumeQuote: string | null;
  weightedAvgPrice: string | null;
  tradeCount: number | null;
  sourceTimestamp: Date;
}

export interface ProviderCandle {
  openTime: Date;
  closeTime: Date;
  open: string;
  high: string;
  low: string;
  close: string;
  volumeBase: string;
  volumeQuote: string;
  tradeCount: number | null;
}

export interface ProviderTrade {
  exchangeTradeId: string;
  price: string;
  quantity: string;
  quoteQuantity: string | null;
  isBuyerMaker: boolean;
  tradedAt: Date;
}

export interface ProviderOrderBook {
  lastUpdateId: string;
  bids: Array<[string, string]>;
  asks: Array<[string, string]>;
  sourceTimestamp: Date;
}

export type CandleIntervalKey = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w';

export interface TickerStreamEvent {
  exchangeSymbol: string;
  lastPrice: string;
  priceChangePct: string | null;
  highPrice: string | null;
  lowPrice: string | null;
  volumeBase: string | null;
  volumeQuote: string | null;
  eventTime: Date;
}

export interface KlineStreamEvent {
  exchangeSymbol: string;
  interval: CandleIntervalKey;
  candle: ProviderCandle;
  isClosed: boolean;
}

export interface MarketDataProvider {
  readonly key: string;
  readonly displayName: string;
  readonly capabilities: ProviderCapabilities;
  isEnabled(): boolean;

  getExchangeInfo(): Promise<ProviderExchangeInfo>;
  getTickers(symbols?: string[]): Promise<ProviderTicker[]>;
  getTicker(exchangeSymbol: string): Promise<ProviderTicker>;
  getHistoricalCandles(
    exchangeSymbol: string,
    interval: CandleIntervalKey,
    options?: { limit?: number; startTime?: Date; endTime?: Date },
  ): Promise<ProviderCandle[]>;
  getOrderBook(exchangeSymbol: string, limit?: number): Promise<ProviderOrderBook>;
  getRecentTrades(exchangeSymbol: string, limit?: number): Promise<ProviderTrade[]>;
  ping(): Promise<{ ok: boolean; latencyMs: number; serverTime?: Date; error?: string }>;
}
