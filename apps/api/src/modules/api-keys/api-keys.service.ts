import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiKeyStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { generateApiKey, hashApiKey } from '../../common/utils/api-key.util';
import { PlansService } from '../plans/plans.service';
import { UsageService } from '../usage/usage.service';

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly plans: PlansService,
    private readonly usage: UsageService,
  ) {}

  private get pepper() {
    return this.config.get<string>('security.apiKeyPepper')!;
  }

  async list(userId: string) {
    const keys = await this.prisma.apiKey.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const usage = await this.prisma.apiUsageDaily.groupBy({
      by: ['apiKeyId'],
      where: { userId, day: { gte: monthStart } },
      _sum: { billableRequests: true, errors: true },
    });
    const usageMap = new Map(usage.map((u) => [u.apiKeyId, u._sum]));
    return keys.map((k) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      maskedKey: `cp_${k.prefix}…`,
      status: k.status,
      lastUsedAt: k.lastUsedAt,
      createdAt: k.createdAt,
      expiresAt: k.expiresAt,
      requestsThisMonth: usageMap.get(k.id)?.billableRequests ?? 0,
      errorsThisMonth: usageMap.get(k.id)?.errors ?? 0,
    }));
  }

  async create(userId: string, name: string, mode: 'live' | 'test' = 'live') {
    const { plan } = await this.plans.effectivePlanForUser(userId);
    const active = await this.prisma.apiKey.count({
      where: { userId, status: ApiKeyStatus.ACTIVE },
    });
    if (active >= plan.maxApiKeys) {
      throw new ForbiddenException({
        code: 'API_KEY_LIMIT_REACHED',
        message: `Your ${plan.name} plan allows ${plan.maxApiKeys} active API key(s). Upgrade to create more.`,
      });
    }
    const generated = generateApiKey(this.pepper, mode);
    const key = await this.prisma.apiKey.create({
      data: {
        userId,
        planId: plan.id,
        name: name.trim().slice(0, 60),
        prefix: generated.prefix,
        keyHash: generated.hash,
      },
    });
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'apikey.create', target: key.id, metadata: { prefix: key.prefix } as Prisma.InputJsonValue },
    });
    return {
      id: key.id,
      name: key.name,
      prefix: key.prefix,
      // Returned exactly once — only the hash is stored.
      key: generated.key,
      warning: 'This key is shown once. CryptoPulse stores only a SHA-256 hash and cannot display it again.',
      createdAt: key.createdAt,
    };
  }

  async rename(userId: string, id: string, name: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, userId } });
    if (!key) throw new NotFoundException('API key not found');
    return this.prisma.apiKey.update({ where: { id }, data: { name: name.trim().slice(0, 60) } });
  }

  async revoke(userId: string, id: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, userId } });
    if (!key) throw new NotFoundException('API key not found');
    await this.prisma.apiKey.update({
      where: { id },
      data: { status: ApiKeyStatus.REVOKED, revokedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'apikey.revoke', target: id, metadata: { prefix: key.prefix } as Prisma.InputJsonValue },
    });
    return { ok: true };
  }

  async usageFor(userId: string, id: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, userId } });
    if (!key) throw new NotFoundException('API key not found');
    const { plan } = await this.plans.effectivePlanForUser(userId);
    const summary = await this.usage.summary(userId, id);
    const endpoints = await this.usage.endpointBreakdown(id);
    return {
      key: { id: key.id, name: key.name, prefix: key.prefix, status: key.status },
      plan: { slug: plan.slug, name: plan.name, monthlyQuota: plan.monthlyQuota, rateLimitPerMinute: plan.rateLimitPerMinute },
      summary,
      endpoints,
      quotaResetAt: summary.periodEnd,
    };
  }

  /** Resolves an incoming secret to its key context. Never logs the secret. */
  async authenticate(rawKey: string) {
    const hash = hashApiKey(rawKey, this.pepper);
    const key = await this.prisma.apiKey.findUnique({
      where: { keyHash: hash },
      include: { user: true, plan: true },
    });
    if (!key) return { error: 'INVALID_API_KEY' as const };
    if (key.status === ApiKeyStatus.REVOKED) return { error: 'API_KEY_REVOKED' as const };
    if (key.status === ApiKeyStatus.EXPIRED) return { error: 'API_KEY_EXPIRED' as const };
    if (key.expiresAt && key.expiresAt < new Date()) return { error: 'API_KEY_EXPIRED' as const };
    if (key.user.status === 'SUSPENDED' || key.user.status === 'DELETED') return { error: 'ACCOUNT_SUSPENDED' as const };

    // Subscription status is always verified server-side; the plan on the key is
    // informational only.
    const { plan } = await this.plans.effectivePlanForUser(key.userId);
    return {
      key,
      user: key.user,
      plan,
      context: {
        apiKeyId: key.id,
        userId: key.userId,
        planSlug: plan.slug,
        planId: plan.id,
        rateLimitPerMinute: plan.rateLimitPerMinute,
        monthlyQuota: plan.monthlyQuota,
        historicalDays: plan.historicalDays,
        allowWebsocket: plan.allowWebsocket,
        allowAdvancedStats: plan.allowAdvancedStats,
        keyPrefix: key.prefix,
      },
    };
  }
}
