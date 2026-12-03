import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { JobsService } from '../queues/jobs.service';
import { MarketQueryService } from '../market/market-query.service';
import { resolvePagination } from '../../common/utils/pagination';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jobs: JobsService,
    private readonly market: MarketQueryService,
  ) {}

  async overview() {
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const [users, activeSubs, activeKeys, requests, revenue, provider, failedJobs] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.subscription.count({ where: { status: { in: ['ACTIVE', 'TRIALING'] } } }),
      this.prisma.apiKey.count({ where: { status: 'ACTIVE' } }),
      this.prisma.apiUsageDaily.aggregate({
        where: { day: { gte: monthStart } },
        _sum: { billableRequests: true, errors: true },
      }),
      this.prisma.payment.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { amount: true } }),
      this.market.getProviderHealthSummary(),
      this.jobs.stats(),
    ]);
    return {
      users,
      activeSubscriptions: activeSubs,
      activeApiKeys: activeKeys,
      requestsThisMonth: requests._sum.billableRequests ?? 0,
      errorsThisMonth: requests._sum.errors ?? 0,
      revenueAllTime: revenue._sum.amount?.toString() ?? '0',
      revenueCurrency: 'USD',
      provider,
      queues: failedJobs,
      systemHealth: await this.systemHealth(),
    };
  }

  async systemHealth() {
    const [db, redis] = await Promise.all([this.prisma.healthCheck(), this.redis.ping()]);
    const lastRun = await this.prisma.collectionRun.findFirst({ orderBy: { startedAt: 'desc' } });
    const lastStat = await this.prisma.marketStatistic.findFirst({ orderBy: { ingestedAt: 'desc' } });
    const failedRuns = await this.prisma.collectionRun.count({
      where: { status: 'FAILED', startedAt: { gte: new Date(Date.now() - 86_400_000) } },
    });
    return {
      database: db,
      redis: { ...redis, fallbackActive: !this.redis.isAvailable },
      lastCollectionRun: lastRun,
      failedRuns24h: failedRuns,
      dataAgeMs: lastStat ? Date.now() - lastStat.ingestedAt.getTime() : null,
      memory: {
        rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      },
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  async users(query: { search?: string; page?: number; limit?: number }) {
    const { page, limit, skip, take } = resolvePagination(query);
    const where: Prisma.UserWhereInput = query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: 'insensitive' } },
            { displayName: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [total, data] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          displayName: true,
          status: true,
          emailVerified: true,
          isDeveloper: true,
          createdAt: true,
          lastLoginAt: true,
          roles: { include: { role: true } },
          _count: { select: { apiKeys: true } },
        },
      }),
    ]);
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async setUserStatus(actorId: string, userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { status } });
    await this.audit(actorId, `admin.user.${status.toLowerCase()}`, userId);
    if (status === 'SUSPENDED') {
      await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    return { ok: true, id: user.id, status: user.status };
  }

  async assignRole(actorId: string, userId: string, roleName: string) {
    const role = await this.prisma.role.upsert({
      where: { name: roleName as never },
      create: { name: roleName as never, description: `${roleName} role` },
      update: {},
    });
    await this.prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      create: { userId, roleId: role.id },
      update: {},
    });
    await this.audit(actorId, 'admin.user.role_assigned', userId, { role: roleName });
    return { ok: true };
  }

  async apiKeys(query: { page?: number; limit?: number }) {
    const { page, limit, skip, take } = resolvePagination(query);
    const [total, data] = await Promise.all([
      this.prisma.apiKey.count(),
      this.prisma.apiKey.findMany({
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { email: true } }, plan: { select: { slug: true } } },
      }),
    ]);
    return {
      data: data.map((k) => ({
        id: k.id,
        prefix: k.prefix,
        name: k.name,
        status: k.status,
        user: k.user.email,
        plan: k.plan?.slug ?? 'free',
        lastUsedAt: k.lastUsedAt,
        createdAt: k.createdAt,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async plans() {
    return this.prisma.apiPlan.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async billing() {
    const [payments, invoices, failedPayments, subscriptions] = await Promise.all([
      this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { email: true } } } }),
      this.prisma.invoice.findMany({ orderBy: { issuedAt: 'desc' }, take: 50 }),
      this.prisma.payment.count({ where: { status: 'FAILED' } }),
      this.prisma.subscription.groupBy({ by: ['status'], _count: { status: true } }),
    ]);
    return { payments, invoices, failedPayments, subscriptions };
  }

  async infrastructure() {
    return {
      health: await this.systemHealth(),
      queues: await this.jobs.stats(),
      failedMarketJobs: await this.jobs.failedJobs('market'),
      collectionRuns: await this.prisma.collectionRun.findMany({ orderBy: { startedAt: 'desc' }, take: 25 }),
      providerHealth: await this.prisma.providerHealth.findMany({ orderBy: { checkedAt: 'desc' }, take: 25 }),
    };
  }

  async auditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 500),
      include: { actor: { select: { email: true } } },
    });
  }

  async triggerJob(jobName: string) {
    const queueMap: Record<string, 'market' | 'analytics' | 'maintenance'> = {
      'sync-exchange-info': 'market',
      'sync-tickers': 'market',
      'compute-trending': 'analytics',
      'cleanup-retention': 'maintenance',
      'snapshot-prices': 'snapshots' as never,
    };
    const queue = queueMap[jobName];
    if (!queue) throw new NotFoundException(`Unknown job ${jobName}`);
    await this.jobs.enqueue(queue as never, jobName, {});
    return { ok: true, job: jobName, queue };
  }

  private async audit(actorId: string, action: string, target?: string, metadata?: Record<string, unknown>) {
    await this.prisma.auditLog.create({ data: { actorId, action, target, metadata: (metadata ?? {}) as Prisma.InputJsonValue } });
  }
}
