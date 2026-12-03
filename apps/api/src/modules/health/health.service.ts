import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { ProviderHealthService } from '../providers/provider-health.service';
import { MarketQueryService } from '../market/market-query.service';

@Injectable()
export class HealthService {
  private readonly startedAt = new Date();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly providerHealth: ProviderHealthService,
    private readonly market: MarketQueryService,
  ) {}

  async report() {
    const [db, redis, market] = await Promise.all([
      this.prisma.healthCheck(),
      this.redis.ping(),
      this.market.getProviderHealthSummary(),
    ]);
    const provider = await this.providerHealth.check().catch((err) => ({
      provider: 'binance',
      status: 'DOWN' as const,
      latencyMs: 0,
      restOk: false,
      wsConnected: false,
      error: (err as Error).message,
    }));

    const checks = {
      database: { ok: db.ok, latencyMs: db.latencyMs, error: db.error },
      redis: { ok: redis.ok, latencyMs: redis.latencyMs, fallbackActive: !this.redis.isAvailable },
      provider: {
        ok: provider.restOk,
        status: provider.status,
        latencyMs: provider.latencyMs,
        wsConnected: provider.wsConnected,
        error: provider.error,
      },
      marketData: {
        // Never report healthy data when it is stale.
        ok: market.dataFresh,
        dataAgeMs: market.dataAgeMs,
        lastIngestedAt: market.latestIngestedAt,
      },
    };

    const criticalOk = checks.database.ok;
    const degraded = !checks.redis.ok || !checks.provider.ok || !checks.marketData.ok;

    return {
      status: !criticalOk ? 'unhealthy' : degraded ? 'degraded' : 'healthy',
      ready: criticalOk,
      version: process.env.APP_VERSION ?? '1.0.0',
      environment: process.env.NODE_ENV ?? 'development',
      startedAt: this.startedAt.toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
