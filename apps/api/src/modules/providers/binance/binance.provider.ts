import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BinanceClient } from './binance.client';
import {
  BinanceExchangeInfo,
  BinanceKline,
  BinanceOrderBook,
  BinanceTicker24h,
  BinanceTrade,
} from './binance.types';
import {
  CandleIntervalKey,
  MarketDataProvider,
  ProviderCandle,
  ProviderCapabilities,
  ProviderExchangeInfo,
  ProviderOrderBook,
  ProviderTicker,
  ProviderTrade,
} from '../market-data-provider.interface';

/** Binance Spot interval codes. */
const INTERVAL_MAP: Record<CandleIntervalKey, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
  '1w': '1w',
};

/**
 * Binance Spot adapter (public market data only).
 *
 * Data returned by Binance is exchange-specific: it reflects Binance order books
 * only. It is never presented as a global market price, and Binance does not
 * provide market capitalisation, circulating supply, dominance or global volume,
 * so those capabilities are declared false and must never be synthesized.
 */
@Injectable()
export class BinanceProvider implements MarketDataProvider {
  readonly key = 'binance';
  readonly displayName = 'Binance';
  readonly capabilities: ProviderCapabilities = {
    marketCap: false,
    circulatingSupply: false,
    globalVolume: false,
    dominance: false,
    ohlcv: true,
    orderBook: true,
    recentTrades: true,
    websocket: true,
  };

  private readonly logger = new Logger(BinanceProvider.name);
  private readonly enabled: boolean;

  constructor(
    private readonly client: BinanceClient,
    config: ConfigService,
  ) {
    this.enabled = config.get<string>('binance.restBase') !== 'disabled';
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number; serverTime?: Date; error?: string }> {
    const start = Date.now();
    try {
      const data = await this.client.get<{ serverTime: number }>('/api/v3/time');
      return { ok: true, latencyMs: Date.now() - start, serverTime: new Date(data.serverTime) };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - start, error: (err as Error).message };
    }
  }

  async getExchangeInfo(): Promise<ProviderExchangeInfo> {
    const raw = await this.client.get<BinanceExchangeInfo>('/api/v3/exchangeInfo');
    return {
      providerKey: this.key,
      exchangeName: this.displayName,
      serverTime: new Date(raw.serverTime),
      symbols: raw.symbols.map((s) => {
        const filter = (type: string) => s.filters.find((f) => (f as Record<string, string>).filterType === type);
        const lotSize = filter('LOT_SIZE') as Record<string, string> | undefined;
        const priceFilter = filter('PRICE_FILTER') as Record<string, string> | undefined;
        const notional = (filter('NOTIONAL') ?? filter('MIN_NOTIONAL')) as Record<string, string> | undefined;
        return {
          exchangeSymbol: s.symbol,
          baseAsset: s.baseAsset,
          quoteAsset: s.quoteAsset,
          status: s.status,
          spotTradingAllowed: s.isSpotTradingAllowed !== false,
          pricePrecision: s.quotePrecision ?? 8,
          quantityPrecision: s.baseAssetPrecision ?? 8,
          minNotional: notional?.minNotional ?? null,
          tickSize: priceFilter?.tickSize ?? null,
          stepSize: lotSize?.stepSize ?? null,
        };
      }),
    };
  }

  async getTickers(symbols?: string[]): Promise<ProviderTicker[]> {
    const raw = await this.client.get<BinanceTicker24h[]>('/api/v3/ticker/24hr');
    const wanted = symbols ? new Set(symbols) : null;
    return raw.filter((t) => !wanted || wanted.has(t.symbol)).map((t) => this.mapTicker(t));
  }

  async getTicker(exchangeSymbol: string): Promise<ProviderTicker> {
    const raw = await this.client.get<BinanceTicker24h>('/api/v3/ticker/24hr', {
      params: { symbol: exchangeSymbol },
    });
    return this.mapTicker(raw);
  }

  async getHistoricalCandles(
    exchangeSymbol: string,
    interval: CandleIntervalKey,
    options: { limit?: number; startTime?: Date; endTime?: Date } = {},
  ): Promise<ProviderCandle[]> {
    const raw = await this.client.get<BinanceKline[]>('/api/v3/klines', {
      params: {
        symbol: exchangeSymbol,
        interval: INTERVAL_MAP[interval],
        limit: Math.min(options.limit ?? 500, 1000),
        startTime: options.startTime ? options.startTime.getTime() : undefined,
        endTime: options.endTime ? options.endTime.getTime() : undefined,
      },
    });
    if (!Array.isArray(raw)) return [];
    return raw.map((k) => ({
      openTime: new Date(k[0]),
      closeTime: new Date(k[6]),
      open: k[1],
      high: k[2],
      low: k[3],
      close: k[4],
      volumeBase: k[5],
      volumeQuote: k[7],
      tradeCount: k[8] ?? null,
    }));
  }

  async getOrderBook(exchangeSymbol: string, limit = 20): Promise<ProviderOrderBook> {
    const raw = await this.client.get<BinanceOrderBook>('/api/v3/depth', {
      params: { symbol: exchangeSymbol, limit: Math.min(limit, 100) },
    });
    return {
      lastUpdateId: String(raw.lastUpdateId),
      bids: raw.bids,
      asks: raw.asks,
      sourceTimestamp: new Date(),
    };
  }

  async getRecentTrades(exchangeSymbol: string, limit = 50): Promise<ProviderTrade[]> {
    const raw = await this.client.get<BinanceTrade[]>('/api/v3/trades', {
      params: { symbol: exchangeSymbol, limit: Math.min(limit, 500) },
    });
    if (!Array.isArray(raw)) return [];
    return raw.map((t) => ({
      exchangeTradeId: String(t.id),
      price: t.price,
      quantity: t.qty,
      quoteQuantity: t.quoteQty ?? null,
      isBuyerMaker: t.isBuyerMaker,
      tradedAt: new Date(t.time),
    }));
  }

  private mapTicker(t: BinanceTicker24h): ProviderTicker {
    return {
      exchangeSymbol: t.symbol,
      lastPrice: t.lastPrice,
      priceChange: t.priceChange ?? null,
      priceChangePct: t.priceChangePercent ?? null,
      openPrice: t.openPrice ?? null,
      highPrice: t.highPrice ?? null,
      lowPrice: t.lowPrice ?? null,
      volumeBase: t.volume ?? null,
      volumeQuote: t.quoteVolume ?? null,
      weightedAvgPrice: t.weightedAvgPrice ?? null,
      tradeCount: typeof t.count === 'number' ? t.count : null,
      sourceTimestamp: new Date(t.closeTime || Date.now()),
    };
  }
}
