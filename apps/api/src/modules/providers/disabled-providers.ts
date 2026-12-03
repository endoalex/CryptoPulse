import { MarketDataProvider, ProviderCapabilities } from './market-data-provider.interface';

/**
 * Placeholder adapters for planned venues.
 *
 * These are registered as DISABLED and every method throws. They exist so that
 * adding a venue later is a matter of implementing one class, not refactoring
 * business logic. They are never used as automatic fallbacks for Binance.
 */
export abstract class DisabledProvider implements MarketDataProvider {
  abstract readonly key: string;
  abstract readonly displayName: string;
  readonly capabilities: ProviderCapabilities = {
    marketCap: false,
    circulatingSupply: false,
    globalVolume: false,
    dominance: false,
    ohlcv: false,
    orderBook: false,
    recentTrades: false,
    websocket: false,
  };

  isEnabled(): boolean {
    return false;
  }

  private fail(): never {
    throw new Error(`Provider "${this.key}" is not implemented and is disabled by configuration`);
  }

  async getExchangeInfo() {
    return this.fail();
  }
  async getTickers() {
    return this.fail();
  }
  async getTicker() {
    return this.fail();
  }
  async getHistoricalCandles() {
    return this.fail();
  }
  async getOrderBook() {
    return this.fail();
  }
  async getRecentTrades() {
    return this.fail();
  }
  async ping() {
    return { ok: false, latencyMs: 0, error: `provider ${this.key} disabled` };
  }
}

export class OkxProvider extends DisabledProvider {
  readonly key = 'okx';
  readonly displayName = 'OKX';
}
export class BybitProvider extends DisabledProvider {
  readonly key = 'bybit';
  readonly displayName = 'Bybit';
}
export class CoinbaseProvider extends DisabledProvider {
  readonly key = 'coinbase';
  readonly displayName = 'Coinbase Exchange';
}
export class KrakenProvider extends DisabledProvider {
  readonly key = 'kraken';
  readonly displayName = 'Kraken';
}
