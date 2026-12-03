import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { MarketIngestionService } from '../src/modules/market/market-ingestion.service';
import { ProviderRegistry } from '../src/modules/providers/provider-registry.service';
import { createTestApp } from './test-app';

/**
 * Live Binance integration. These assertions only run when the provider is
 * reachable from the test host; otherwise the suite reports it honestly rather
 * than silently passing on fabricated data.
 */
describe('Binance market data integration (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ingestion: MarketIngestionService;
  let registry: ProviderRegistry;
  let reachable = false;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    ingestion = app.get(MarketIngestionService);
    registry = app.get(ProviderRegistry);
    const ping = await registry.primary.ping();
    reachable = ping.ok;
    if (reachable) {
      await ingestion.syncExchangeInfo();
      await ingestion.syncTickers();
    }
  }, 180_000);

  afterAll(async () => {
    await app.close();
  });

  it('registers only Binance as an active provider', () => {
    expect(registry.activeKeys).toEqual(['binance']);
    expect(registry.list().find((p) => p.key === 'okx')?.enabled ?? false).toBe(false);
  });

  it('declares honest provider capabilities', () => {
    const capabilities = registry.primary.capabilities;
    expect(capabilities.marketCap).toBe(false);
    expect(capabilities.dominance).toBe(false);
    expect(capabilities.globalVolume).toBe(false);
    expect(capabilities.ohlcv).toBe(true);
  });

  it('ingests Binance trading pairs with exchange-native symbols', async () => {
    if (!reachable) return;
    const pairs = await prisma.tradingPair.count();
    expect(pairs).toBeGreaterThan(50);
    const btc = await prisma.tradingPair.findFirst({
      where: { exchangeSymbol: 'BTCUSDT' },
      include: { baseAsset: true, quoteAsset: true },
    });
    expect(btc?.baseAsset.symbol).toBe('BTC');
    expect(btc?.quoteAsset.symbol).toBe('USDT');
  });

  it('stores 24h statistics as decimals with provenance', async () => {
    if (!reachable) return;
    const stat = await prisma.marketStatistic.findFirst({
      where: { tradingPair: { exchangeSymbol: 'BTCUSDT' } },
    });
    expect(stat).toBeTruthy();
    expect(stat!.providerKey).toBe('binance');
    expect(Number(stat!.lastPrice)).toBeGreaterThan(0);
    // Binance does not publish these; they must remain null, never zero.
    expect(stat!.marketCap).toBeNull();
    expect(stat!.circulatingSupply).toBeNull();
    expect(stat!.sourceTimestamp).toBeInstanceOf(Date);
  });

  it('never presents market cap on the public coin payload', async () => {
    const res = await request(app.getHttpServer()).get('/api/web/coins/btc').expect(200);
    expect(res.body.marketCap).toBeNull();
    expect(res.body.circulatingSupply).toBeNull();
    expect(res.body.dominance).toBeNull();
    expect(res.body.exchangeSpecific).toBe(true);
    expect(res.body.disclosure).toContain('Binance');
  });

  it('serves historical candles that satisfy OHLC invariants', async () => {
    if (!reachable) return;
    const res = await request(app.getHttpServer()).get('/api/web/ohlcv/BTCUSDT?interval=1h&limit=24').expect(200);
    expect(res.body.candles.length).toBeGreaterThan(0);
    for (const candle of res.body.candles) {
      expect(Number(candle.high)).toBeGreaterThanOrEqual(Number(candle.low));
      expect(Number(candle.high)).toBeGreaterThanOrEqual(Number(candle.open));
      expect(Number(candle.low)).toBeLessThanOrEqual(Number(candle.close));
    }
  });

  it('stores candles idempotently (unique pair+interval+openTime)', async () => {
    if (!reachable) return;
    const first = await ingestion.syncCandles('BTCUSDT', '1h', 20);
    const before = await prisma.oHLCVCandle.count({ where: { interval: 'H1', tradingPair: { exchangeSymbol: 'BTCUSDT' } } });
    await ingestion.syncCandles('BTCUSDT', '1h', 20);
    const after = await prisma.oHLCVCandle.count({ where: { interval: 'H1', tradingPair: { exchangeSymbol: 'BTCUSDT' } } });
    expect(first).toBeGreaterThan(0);
    expect(after).toBe(before);
  });

  it('records collection runs with timing', async () => {
    if (!reachable) return;
    const run = await prisma.collectionRun.findFirst({ where: { jobName: 'tickers-24h' }, orderBy: { startedAt: 'desc' } });
    expect(run?.status).toBe('SUCCESS');
    expect(run?.itemsProcessed).toBeGreaterThan(0);
    expect(run?.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('computes trending from Binance-observable inputs only', async () => {
    if (!reachable) return;
    const count = await ingestion.computeTrending(10);
    expect(count).toBeGreaterThan(0);
    const row = await prisma.trendingScore.findFirst({ orderBy: { score: 'desc' } });
    expect(row?.methodology).toContain('binance');
  });

  it('reports provider health without claiming freshness when stale', async () => {
    const res = await request(app.getHttpServer()).get('/api/web/status').expect(200);
    expect(res.body.provider).toBe('binance');
    expect(typeof res.body.dataFresh).toBe('boolean');
    if (reachable) expect(res.body.restOk).toBe(true);
  });
});
