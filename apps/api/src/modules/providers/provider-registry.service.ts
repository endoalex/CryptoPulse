import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { MarketDataProvider } from './market-data-provider.interface';
import { BinanceProvider } from './binance/binance.provider';

/**
 * Central registry of market-data providers.
 *
 * Only providers explicitly enabled in configuration are active. Future adapters
 * (OKX, Bybit, Coinbase Exchange, Kraken) are registered as disabled placeholders
 * and are never used as automatic fallbacks.
 */
@Injectable()
export class ProviderRegistry implements OnModuleInit {
  private readonly logger = new Logger(ProviderRegistry.name);
  private readonly providers = new Map<string, MarketDataProvider>();

  constructor(private readonly binance: BinanceProvider) {}

  onModuleInit() {
    this.register(this.binance);
    this.logger.log(`Active market-data providers: ${this.activeKeys.join(', ') || 'none'}`);
  }

  register(provider: MarketDataProvider) {
    this.providers.set(provider.key, provider);
  }

  get(key: string): MarketDataProvider {
    const provider = this.providers.get(key);
    if (!provider) throw new Error(`Unknown market-data provider: ${key}`);
    return provider;
  }

  get primary(): MarketDataProvider {
    return this.binance;
  }

  get activeKeys(): string[] {
    return [...this.providers.values()].filter((p) => p.isEnabled()).map((p) => p.key);
  }

  list(): Array<{ key: string; displayName: string; enabled: boolean; capabilities: MarketDataProvider['capabilities'] }> {
    return [...this.providers.values()].map((p) => ({
      key: p.key,
      displayName: p.displayName,
      enabled: p.isEnabled(),
      capabilities: p.capabilities,
    }));
  }
}
