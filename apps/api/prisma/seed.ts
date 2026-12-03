/* eslint-disable no-console */
import { PlanTier, PrismaClient, RoleName } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PERMISSIONS = [
  'market.read',
  'market.admin',
  'users.read',
  'users.admin',
  'billing.read',
  'billing.admin',
  'apikeys.manage',
  'admin.access',
  'audit.read',
];

const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  USER: ['market.read'],
  DEVELOPER: ['market.read', 'apikeys.manage'],
  ADMIN: ['market.read', 'market.admin', 'users.read', 'billing.read', 'apikeys.manage', 'admin.access', 'audit.read'],
  SUPERADMIN: PERMISSIONS,
};

/**
 * Commercial plan configuration lives in PostgreSQL, never in code.
 * Prices and quotas below are the initial catalogue and can be edited by an
 * administrator without a deployment.
 */
const PLANS = [
  {
    slug: 'free',
    name: 'Free',
    tier: PlanTier.FREE,
    description: 'Explore the API with standard caching and basic market endpoints.',
    priceMonthly: '0.00',
    priceYearly: '0.00',
    monthlyQuota: 1000,
    rateLimitPerMinute: 10,
    maxApiKeys: 1,
    historicalDays: 7,
    allowWebsocket: false,
    wsConcurrentStreams: 0,
    allowAdvancedStats: false,
    sortOrder: 1,
    features: {
      endpoints: ['/coins', '/prices', '/tickers', '/markets', '/search', '/exchanges'],
      caching: 'standard (20s)',
      support: 'community',
    },
  },
  {
    slug: 'starter',
    name: 'Starter',
    tier: PlanTier.STARTER,
    description: 'For side projects that need higher volume and historical candles.',
    priceMonthly: '19.00',
    priceYearly: '190.00',
    monthlyQuota: 50_000,
    rateLimitPerMinute: 60,
    maxApiKeys: 3,
    historicalDays: 30,
    allowWebsocket: false,
    wsConcurrentStreams: 0,
    allowAdvancedStats: false,
    sortOrder: 2,
    features: {
      endpoints: ['all free endpoints', '/history', '/ohlcv'],
      caching: 'standard',
      support: 'email (48h)',
    },
  },
  {
    slug: 'pro',
    name: 'Pro',
    tier: PlanTier.PRO,
    description: 'Production workloads with realtime streams and order book access.',
    priceMonthly: '79.00',
    priceYearly: '790.00',
    monthlyQuota: 500_000,
    rateLimitPerMinute: 300,
    maxApiKeys: 10,
    historicalDays: 365,
    allowWebsocket: true,
    wsConcurrentStreams: 25,
    allowAdvancedStats: true,
    sortOrder: 3,
    features: {
      endpoints: ['all starter endpoints', '/markets/:pair/orderbook', '/markets/:pair/trades', '/trending'],
      caching: 'short (5s)',
      support: 'email (24h)',
    },
  },
  {
    slug: 'business',
    name: 'Business',
    tier: PlanTier.BUSINESS,
    description: 'High concurrency with priority support and generous quotas.',
    priceMonthly: '299.00',
    priceYearly: '2990.00',
    monthlyQuota: 5_000_000,
    rateLimitPerMinute: 1200,
    maxApiKeys: 25,
    historicalDays: 730,
    allowWebsocket: true,
    wsConcurrentStreams: 100,
    allowAdvancedStats: true,
    sortOrder: 4,
    features: {
      endpoints: ['all pro endpoints'],
      caching: 'short (2s)',
      support: 'priority (8h)',
      concurrency: 'high',
    },
  },
  {
    slug: 'enterprise',
    name: 'Enterprise',
    tier: PlanTier.ENTERPRISE,
    description: 'Negotiated pricing, custom quotas and dedicated support.',
    priceMonthly: '0.00',
    priceYearly: '0.00',
    monthlyQuota: 50_000_000,
    rateLimitPerMinute: 6000,
    maxApiKeys: 100,
    historicalDays: 3650,
    allowWebsocket: true,
    wsConcurrentStreams: 500,
    allowAdvancedStats: true,
    isPublic: false,
    sortOrder: 5,
    features: {
      endpoints: ['all endpoints'],
      caching: 'custom',
      support: 'dedicated',
      concurrency: 'custom',
      notes: 'Contact sales; quotas are provisioned per contract.',
    },
  },
];

async function main() {
  console.log('Seeding roles and permissions...');
  const permissionRecords = await Promise.all(
    PERMISSIONS.map((key) =>
      prisma.permission.upsert({
        where: { key },
        create: { key, label: key.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) },
        update: {},
      }),
    ),
  );
  const permissionByKey = new Map(permissionRecords.map((p) => [p.key, p]));

  for (const roleName of Object.values(RoleName)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      create: { name: roleName, description: `${roleName} role` },
      update: {},
    });
    for (const key of ROLE_PERMISSIONS[roleName]) {
      const permission = permissionByKey.get(key);
      if (!permission) continue;
      await prisma.permission.update({
        where: { id: permission.id },
        data: { roles: { connect: { id: role.id } } },
      });
    }
  }

  console.log('Seeding API plans...');
  for (const plan of PLANS) {
    const { slug, ...data } = plan;
    await prisma.apiPlan.upsert({
      where: { slug },
      create: { slug, ...data, currency: 'USD', isActive: true },
      update: { ...data },
    });
  }

  console.log('Seeding provider source + exchange...');
  const exchange = await prisma.exchange.upsert({
    where: { slug: 'binance' },
    create: {
      slug: 'binance',
      name: 'Binance',
      status: 'HEALTHY',
      country: 'Global',
      websiteUrl: 'https://www.binance.com',
      providerKey: 'binance',
      isEnabled: true,
    },
    update: { isEnabled: true, providerKey: 'binance' },
  });

  await prisma.providerSource.upsert({
    where: { key: 'binance' },
    create: {
      key: 'binance',
      displayName: 'Binance Spot (public market data)',
      exchangeId: exchange.id,
      baseUrl: process.env.BINANCE_REST_BASE ?? 'https://data-api.binance.vision',
      wsUrl: process.env.BINANCE_WS_BASE ?? 'wss://data-stream.binance.vision',
      isActive: true,
      rateLimitPerMinute: 1200,
      capabilities: {
        marketCap: false,
        circulatingSupply: false,
        globalVolume: false,
        dominance: false,
        ohlcv: true,
        orderBook: true,
        recentTrades: true,
        websocket: true,
        authRequired: false,
        note: 'Public Spot endpoints only. No trading permissions requested.',
      },
      notes: 'Exclusive initial provider. Redistribution of Binance market data is subject to Binance terms.',
    },
    update: { isActive: true },
  });

  for (const disabled of ['okx', 'bybit', 'coinbase', 'kraken']) {
    await prisma.providerSource.upsert({
      where: { key: disabled },
      create: {
        key: disabled,
        displayName: disabled.toUpperCase(),
        baseUrl: 'disabled',
        wsUrl: 'disabled',
        isActive: false,
        rateLimitPerMinute: 0,
        capabilities: { enabled: false, reason: 'Adapter not implemented; registered as a disabled placeholder.' },
        notes: 'Future provider adapter. Never used as an automatic fallback for Binance.',
      },
      update: { isActive: false },
    });
  }

  const adminEmail = (process.env.ADMIN_EMAIL ?? 'admin@cryptopulse.local').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
  const superAdmin = await prisma.role.findUnique({ where: { name: RoleName.SUPERADMIN } });
  const userRole = await prisma.role.findUnique({ where: { name: RoleName.USER } });
  if (!superAdmin || !userRole) throw new Error('Roles missing after seed');

  const passwordHash = await bcrypt.hash(adminPassword, 10);
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      email: adminEmail,
      passwordHash,
      displayName: 'CryptoPulse Admin',
      emailVerified: true,
      status: 'ACTIVE',
      isDeveloper: true,
      profile: { create: {} },
      roles: { create: [{ roleId: userRole.id }, { roleId: superAdmin.id }] },
    },
    update: { status: 'ACTIVE', emailVerified: true },
  });
  console.log(`Admin ready: ${admin.email} (password from ADMIN_PASSWORD env, default "ChangeMe123!")`);

  const free = await prisma.apiPlan.findUnique({ where: { slug: 'free' } });
  if (free) {
    const existing = await prisma.subscription.findFirst({ where: { userId: admin.id, status: 'ACTIVE' } });
    if (!existing) {
      await prisma.subscription.create({
        data: {
          userId: admin.id,
          planId: free.id,
          status: 'ACTIVE',
          provider: 'internal',
          currentPeriodEnd: new Date(Date.now() + 365 * 86_400_000),
        },
      });
    }
  }

  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
