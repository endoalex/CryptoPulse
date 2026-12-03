import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { ApiKeyContext } from '../../common/decorators/api-key-ctx.decorator';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

export interface QuotaResult {
  allowed: boolean;
  quota: number;
  used: number;
  remaining: number;
  resetAt: string;
}

/**
 * Usage accounting.
 *
 * Quota reservations and rate-limit counters are atomic in Redis so that
 * concurrent requests cannot bypass a monthly quota. Persistence to PostgreSQL is
 * an atomic upsert-increment per request (idempotent), and failed (4xx/5xx)
 * requests are recorded but not billed — see `isBillable`.
 */
@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);
  private readonly fallbackCounters = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  private minuteBucket(now = new Date()) {
    return Math.floor(now.getTime() / 60_000);
  }

  private monthKey(now = new Date()) {
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  private monthResetAt(now = new Date()) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  }

  async checkRateLimit(ctx: ApiKeyContext): Promise<RateLimitResult> {
    const bucket = this.minuteBucket();
    const key = `cp:rl:${ctx.apiKeyId}:${bucket}`;
    const { count, ttl } = await this.redis.incrWithTtl(key, 60);
    const limit = ctx.rateLimitPerMinute;
    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetSeconds: ttl || 60 - (Math.floor(Date.now() / 1000) % 60),
    };
  }

  /** Atomically reserves one request against the monthly quota. */
  async reserveQuota(ctx: ApiKeyContext): Promise<QuotaResult> {
    const now = new Date();
    const month = this.monthKey(now);
    const key = `cp:quota:${ctx.apiKeyId}:${month}`;
    const quota = ctx.monthlyQuota;
    const resetAt = this.monthResetAt(now).toISOString();

    const { count } = await this.redis.incrWithTtl(key, 32 * 86_400);
    if (count > quota) {
      // Give the reservation back so the counter reflects real usage.
      const client = this.redis.getClient();
      if (client && this.redis.isAvailable) {
        try {
          await client.decr(key);
        } catch {
          /* fallback below */
        }
      } else {
        const entry = this.fallbackCounters.get(key);
        if (entry) entry.count = Math.max(0, entry.count - 1);
      }
      const used = await this.monthlyUsage(ctx.apiKeyId, now);
      return { allowed: false, quota, used, remaining: 0, resetAt };
    }
    return { allowed: true, quota, used: count, remaining: Math.max(0, quota - count), resetAt };
  }

  async monthlyUsage(apiKeyId: string, now = new Date()): Promise<number> {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const result = await this.prisma.apiUsageDaily.aggregate({
      where: { apiKeyId, day: { gte: start } },
      _sum: { billableRequests: true },
    });
    return result._sum.billableRequests ?? 0;
  }

  /** Client errors (4xx) and server errors (5xx) do not consume quota. */
  isBillable(statusCode: number): boolean {
    return statusCode < 400;
  }

  async record(params: {
    apiKeyId: string;
    userId: string;
    endpoint: string;
    method: string;
    statusCode: number;
    latencyMs: number;
    ip?: string;
    userAgent?: string;
    requestId?: string;
  }): Promise<void> {
    const billable = this.isBillable(params.statusCode);
    const day = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    try {
      await this.prisma.$executeRaw`
        INSERT INTO "ApiUsageDaily" ("id","apiKeyId","userId","day","requests","billableRequests","errors")
        VALUES (${`${params.apiKeyId}-${day.toISOString().slice(0, 10)}`}, ${params.apiKeyId}, ${params.userId}, ${day}::date, 1, ${billable ? 1 : 0}, ${billable ? 0 : 1})
        ON CONFLICT ("apiKeyId","day") DO UPDATE SET
          "requests" = "ApiUsageDaily"."requests" + 1,
          "billableRequests" = "ApiUsageDaily"."billableRequests" + ${billable ? 1 : 0},
          "errors" = "ApiUsageDaily"."errors" + ${billable ? 0 : 1}
      `;
    } catch (err) {
      this.logger.warn(`Usage persistence failed: ${(err as Error).message}`);
    }

    // Request log is best-effort and sampled to keep write volume sane.
    if (Math.random() < 0.25 || !billable) {
      try {
        await this.prisma.apiRequestLog.create({
          data: {
            apiKeyId: params.apiKeyId,
            endpoint: params.endpoint,
            method: params.method,
            statusCode: params.statusCode,
            latencyMs: params.latencyMs,
            billable,
            ip: params.ip?.slice(0, 64),
            userAgent: params.userAgent?.slice(0, 255),
            requestId: params.requestId,
          },
        });
      } catch (err) {
        this.logger.debug(`Request log failed: ${(err as Error).message}`);
      }
    }
  }

  async summary(userId: string, apiKeyId?: string) {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const where: Prisma.ApiUsageDailyWhereInput = {
      userId,
      day: { gte: start },
      ...(apiKeyId ? { apiKeyId } : {}),
    };
    const [total, byKey, byDay] = await Promise.all([
      this.prisma.apiUsageDaily.aggregate({ where, _sum: { billableRequests: true, requests: true, errors: true } }),
      this.prisma.apiUsageDaily.groupBy({
        by: ['apiKeyId'],
        where,
        _sum: { billableRequests: true, errors: true },
      }),
      this.prisma.apiUsageDaily.groupBy({
        by: ['day'],
        where,
        _sum: { billableRequests: true, errors: true },
        orderBy: { day: 'asc' },
      }),
    ]);
    return {
      periodStart: start.toISOString(),
      periodEnd: this.monthResetAt(now).toISOString(),
      billableRequests: total._sum.billableRequests ?? 0,
      totalRequests: total._sum.requests ?? 0,
      errors: total._sum.errors ?? 0,
      byKey,
      byDay: byDay.map((d) => ({ day: d.day, requests: d._sum.billableRequests ?? 0, errors: d._sum.errors ?? 0 })),
    };
  }

  async endpointBreakdown(apiKeyId: string, limit = 20) {
    const rows = await this.prisma.apiRequestLog.groupBy({
      by: ['endpoint'],
      where: { apiKeyId },
      _count: { endpoint: true },
      _avg: { latencyMs: true },
      orderBy: { _count: { endpoint: 'desc' } },
      take: limit,
    });
    return rows.map((r) => ({ endpoint: r.endpoint, requests: r._count.endpoint, avgLatencyMs: Math.round(r._avg.latencyMs ?? 0) }));
  }
}
