import { Injectable } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.service';
import { CacheKeys, CacheTtl } from './cache-keys';
import { NormalizedTicker } from './market.types';

@Injectable()
export class MarketCacheService {
  constructor(private readonly redis: RedisService) {}

  async getTickers(): Promise<NormalizedTicker[] | null> {
    return this.redis.getJson<NormalizedTicker[]>(CacheKeys.tickersAll);
  }

  async setTickers(tickers: NormalizedTicker[]): Promise<void> {
    await this.redis.setJson(CacheKeys.tickersAll, tickers, CacheTtl.tickersSeconds);
  }

  async getTicker(symbol: string): Promise<NormalizedTicker | null> {
    return this.redis.getJson<NormalizedTicker>(CacheKeys.ticker(symbol.toUpperCase()));
  }

  async setTicker(ticker: NormalizedTicker): Promise<void> {
    await this.redis.setJson(CacheKeys.ticker(ticker.symbol), ticker, CacheTtl.tickerSeconds);
  }

  async getJson<T>(key: string): Promise<T | null> {
    return this.redis.getJson<T>(key);
  }

  async setJson(key: string, value: unknown, ttl: number): Promise<void> {
    await this.redis.setJson(key, value, ttl);
  }

  /** Invalidate derived views after a successful ingestion cycle. */
  async invalidateDerived(): Promise<void> {
    await this.redis.del(
      CacheKeys.overview,
      CacheKeys.trending,
      CacheKeys.exchanges,
    );
  }
}
