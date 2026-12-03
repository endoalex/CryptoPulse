import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { MarketIngestionService } from '../src/modules/market/market-ingestion.service';
import { createTestApp, uniqueEmail } from './test-app';

describe('API keys, quotas and the public API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let accessToken = '';
  let apiKey = '';
  let apiKeyId = '';
  let providerAvailable = false;
  const email = uniqueEmail('api');

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const ingestion = app.get(MarketIngestionService);

    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'Str0ngPassword1', isDeveloper: true })
      .expect(201);
    accessToken = res.body.accessToken;

    // Real Binance integration: ingest live exchange info + tickers.
    try {
      await ingestion.syncExchangeInfo();
      await ingestion.syncTickers();
      providerAvailable = true;
    } catch {
      providerAvailable = false;
    }
  }, 120_000);

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.cryptopulse.local' } } });
    await app.close();
  });

  it('creates an API key and returns the secret exactly once', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/developer/api-keys')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'e2e key' })
      .expect(201);
    expect(res.body.key).toMatch(/^cp_live_[a-f0-9]{12}_/);
    expect(res.body.warning).toContain('shown');
    apiKey = res.body.key;
    apiKeyId = res.body.id;

    const stored = await prisma.apiKey.findUnique({ where: { id: apiKeyId } });
    expect(stored?.keyHash).toHaveLength(64);
    expect(JSON.stringify(stored)).not.toContain(apiKey);
  });

  it('lists keys with masked values only', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/developer/api-keys')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body[0].maskedKey).toContain('…');
    expect(JSON.stringify(res.body)).not.toContain(apiKey);
  });

  it('rejects requests without a key', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/prices').expect(401);
    expect(res.body.error.code).toBe('API_KEY_MISSING');
  });

  it('rejects an unknown key', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/prices')
      .set('X-API-Key', 'cp_live_aaaaaaaaaaaa_invalid')
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_API_KEY');
  });

  it('serves prices with rate limit and quota headers', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/prices/BTC')
      .set('X-API-Key', apiKey)
      .expect(200);
    expect(res.body.provider).toBe('binance');
    expect(res.body.exchangeSpecific).toBe(true);
    expect(res.headers['x-ratelimit-limit']).toBe('10');
    expect(Number(res.headers['x-ratelimit-remaining'])).toBeLessThanOrEqual(10);
    expect(res.headers['x-quota-limit']).toBe('1000');
    expect(res.headers['x-request-id']).toBeTruthy();
    if (providerAvailable) {
      expect(Number(res.body.price)).toBeGreaterThan(0);
    }
  });

  it('enforces the free plan history window', async () => {
    if (!providerAvailable) return;
    const res = await request(app.getHttpServer())
      .get('/api/v1/history/btc?period=1Y')
      .set('X-API-Key', apiKey)
      .expect(403);
    expect(res.body.error.code).toBe('PLAN_HISTORICAL_LIMIT');
  });

  it('returns candles within the free plan window', async () => {
    if (!providerAvailable) return;
    const res = await request(app.getHttpServer())
      .get('/api/v1/history/btc?period=7D')
      .set('X-API-Key', apiKey)
      .expect(200);
    expect(res.body.provider).toBe('binance');
    expect(res.body.candles.length).toBeGreaterThan(10);
    const candle = res.body.candles[0];
    expect(Number(candle.high)).toBeGreaterThanOrEqual(Number(candle.low));
  });

  it('returns 404 for an untracked symbol', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/prices/NOTAREALCOIN')
      .set('X-API-Key', apiKey)
      .expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('enforces the per-minute rate limit', async () => {
    let limited = false;
    for (let i = 0; i < 14; i++) {
      const res = await request(app.getHttpServer()).get('/api/v1/prices/ETH').set('X-API-Key', apiKey);
      if (res.status === 429) {
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
  });

  it('records usage for billable requests only', async () => {
    const usage = await prisma.apiUsageDaily.findMany({ where: { apiKeyId } });
    expect(usage.length).toBeGreaterThan(0);
    expect(usage[0].billableRequests).toBeGreaterThan(0);
  });

  it('enforces the plan API key limit', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/developer/api-keys')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'second key' })
      .expect(403);
    expect(res.body.error.code).toBe('API_KEY_LIMIT_REACHED');
  });

  it('forbids non-admins from the admin surface', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects a webhook without a valid signature', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/billing/webhook')
      .set('stripe-signature', 't=1,v1=deadbeef')
      .send({ id: 'evt_test', type: 'checkout.session.completed' })
      .expect(400);
    expect(['SIGNATURE_INVALID', 'PAYMENTS_NOT_CONFIGURED']).toContain(res.body.error.code);
  });

  it('revokes a key and rejects it immediately', async () => {
    await request(app.getHttpServer())
      .delete(`/api/developer/api-keys/${apiKeyId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const res = await request(app.getHttpServer()).get('/api/v1/prices').set('X-API-Key', apiKey).expect(401);
    expect(res.body.error.code).toBe('API_KEY_REVOKED');
  });

  it('exposes first-party web endpoints without a key', async () => {
    const res = await request(app.getHttpServer()).get('/api/web/overview').expect(200);
    expect(res.body.provider).toBe('binance');
    expect(res.body.marketCap).toBeNull();
    expect(res.body.btcDominance).toBeNull();
  });

  it('reports health with dependency detail', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.checks.database.ok).toBe(true);
    expect(['healthy', 'degraded']).toContain(res.body.status);
  });
});
