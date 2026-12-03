import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CandleInterval, CollectionRunStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toDecimal } from '../../common/utils/decimal';
import { slugify } from '../../common/utils/format';
import { ProviderRegistry } from '../providers/provider-registry.service';
import { CandleIntervalKey, ProviderCandle, ProviderTicker } from '../providers/market-data-provider.interface';
import { SymbolNormalizer, STABLECOINS } from '../providers/symbol-normalizer';
import { MarketValidationService } from './market-validation.service';
import { MarketCacheService } from './market-cache.service';
import { MetadataService } from './metadata.service';
import { NormalizedTicker } from './market.types';

const INTERVAL_ENUM: Record<CandleIntervalKey, CandleInterval> = {
  '1m': 'M1',
  '5m': 'M5',
  '15m': 'M15',
  '30m': 'M30',
  '1h': 'H1',
  '4h': 'H4',
  '1d': 'D1',
  '1w': 'W1',
};

/** Quote assets tracked by the platform. Binance USDT is the primary market. */
export const TRACKED_QUOTES = ['USDT', 'USDC', 'FDUSD', 'BTC', 'ETH', 'BNB'];

@Injectable()
export class MarketIngestionService {
  private readonly logger = new Logger(MarketIngestionService.name);
  private syncing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly registry: ProviderRegistry,
    private readonly validation: MarketValidationService,
    private readonly cache: MarketCacheService,
    private readonly metadata: MetadataService,
  ) {}

  get isSyncing() {
    return this.syncing;
  }

  private async runRecord<T>(jobName: string, fn: () => Promise<T>): Promise<T> {
    const run = await this.prisma.collectionRun.create({
      data: { jobName, providerKey: this.registry.primary.key, status: CollectionRunStatus.RUNNING },
    });
    const started = Date.now();
    try {
      const result = await fn();
      const processed = typeof result === 'number' ? result : 0;
      await this.prisma.collectionRun.update({
        where: { id: run.id },
        data: {
          status: CollectionRunStatus.SUCCESS,
          itemsProcessed: processed,
          durationMs: Date.now() - started,
          finishedAt: new Date(),
        },
      });
      return result;
    } catch (err) {
      await this.prisma.collectionRun.update({
        where: { id: run.id },
        data: {
          status: CollectionRunStatus.FAILED,
          error: (err as Error).message.slice(0, 500),
          durationMs: Date.now() - started,
          finishedAt: new Date(),
        },
      });
      throw err;
    }
  }

  async ensureExchange() {
    return this.prisma.exchange.upsert({
      where: { slug: 'binance' },
      create: {
        slug: 'binance',
        name: 'Binance',
        status: 'HEALTHY',
        websiteUrl: 'https://www.binance.com',
        providerKey: 'binance',
        isEnabled: true,
        country: 'Global',
      },
      update: { isEnabled: true },
    });
  }

  /** Synchronises exchangeInfo: assets + trading pairs (symbol precision, filters). */
  async syncExchangeInfo(): Promise<number> {
    return this.runRecord('exchange-info', async () => {
      const provider = this.registry.primary;
      const info = await provider.getExchangeInfo();
      const exchange = await this.ensureExchange();

      const wanted = info.symbols.filter(
        (s) => s.status === 'TRADING' && s.spotTradingAllowed && TRACKED_QUOTES.includes(s.quoteAsset),
      );

      const assetSymbols = new Map<string, string>(); // symbol -> quote hint
      for (const s of wanted) {
        assetSymbols.set(SymbolNormalizer.toExchangeSymbol(s.baseAsset), s.baseAsset);
        assetSymbols.set(SymbolNormalizer.toExchangeSymbol(s.quoteAsset), s.quoteAsset);
      }

      await this.prisma.asset.createMany({
        data: [...assetSymbols.keys()].map((symbol) => {
          const meta = this.metadata.get(symbol);
          return {
            symbol,
            name: meta?.name ?? symbol,
            slug: slugify(symbol),
            websiteUrl: meta?.website ?? null,
            description: meta?.description ?? null,
            metadataSource: meta ? 'curated' : null,
            metadataUpdatedAt: meta ? new Date() : null,
            isStablecoin: STABLECOINS.has(symbol),
          };
        }),
        skipDuplicates: true,
      });

      const assets = await this.prisma.asset.findMany({ select: { id: true, symbol: true } });
      const assetIdBySymbol = new Map(assets.map((a) => [a.symbol, a.id]));

      let upserts = 0;
      for (const s of wanted) {
        const base = SymbolNormalizer.toExchangeSymbol(s.baseAsset);
        const quote = SymbolNormalizer.toExchangeSymbol(s.quoteAsset);
        const baseId = assetIdBySymbol.get(base);
        const quoteId = assetIdBySymbol.get(quote);
        if (!baseId || !quoteId) continue;
        await this.prisma.tradingPair.upsert({
          where: { exchangeId_exchangeSymbol: { exchangeId: exchange.id, exchangeSymbol: s.exchangeSymbol } },
          create: {
            exchangeId: exchange.id,
            exchangeSymbol: s.exchangeSymbol,
            baseAssetId: baseId,
            quoteAssetId: quoteId,
            status: s.status,
            isSpotTradingAllowed: s.spotTradingAllowed,
            pricePrecision: s.pricePrecision,
            quantityPrecision: s.quantityPrecision,
            minNotional: toDecimal(s.minNotional),
            tickSize: toDecimal(s.tickSize),
            stepSize: toDecimal(s.stepSize),
          },
          update: {
            status: s.status,
            isSpotTradingAllowed: s.spotTradingAllowed,
            pricePrecision: s.pricePrecision,
            quantityPrecision: s.quantityPrecision,
            minNotional: toDecimal(s.minNotional),
            tickSize: toDecimal(s.tickSize),
            stepSize: toDecimal(s.stepSize),
          },
        });
        upserts++;
      }

      // Delist pairs that Binance no longer reports as TRADING.
      const liveSymbols = wanted.map((s) => s.exchangeSymbol);
      await this.prisma.tradingPair.updateMany({
        where: { exchangeId: exchange.id, exchangeSymbol: { notIn: liveSymbols } },
        data: { status: 'BREAK' },
      });

      this.logger.log(`Exchange info synced: ${upserts} trading pairs, ${assetSymbols.size} assets`);
      return upserts;
    });
  }

  /** Pulls 24h tickers in a single request and upserts normalized statistics. */
  async syncTickers(): Promise<number> {
    if (this.syncing) {
      this.logger.debug('Ticker sync already running, skipping overlapping run');
      return 0;
    }
    this.syncing = true;
    try {
      return await this.runRecord('tickers-24h', async () => {
        const provider = this.registry.primary;
        const pairs = await this.prisma.tradingPair.findMany({
          where: { status: 'TRADING', exchange: { slug: 'binance' } },
          include: { baseAsset: true, quoteAsset: true, exchange: true },
        });
        if (!pairs.length) {
          this.logger.warn('No trading pairs in database; run exchange-info sync first');
          return 0;
        }
        const bySymbol = new Map(pairs.map((p) => [p.exchangeSymbol, p]));
        const tickers = await provider.getTickers();
        const now = new Date();
        const normalized: NormalizedTicker[] = [];
        let rejected = 0;

        for (const ticker of tickers) {
          const pair = bySymbol.get(ticker.exchangeSymbol);
          if (!pair) continue;
          const result = this.validation.validateTicker(ticker, now);
          if (!result.valid) {
            rejected++;
            this.logger.debug(`Rejected ${ticker.exchangeSymbol}: ${result.reasons.join(',')}`);
            continue;
          }
          normalized.push(this.toNormalized(ticker, pair, result.stale));
        }

        // Batch upserts (one row per pair — the current 24h window).
        const batches = chunk(normalized, 100);
        for (const batch of batches) {
          await this.prisma.$transaction(
            batch.map((t) =>
              this.prisma.marketStatistic.upsert({
                where: { tradingPairId: t.tradingPairId },
                create: {
                  tradingPairId: t.tradingPairId,
                  assetId: t.assetId,
                  providerKey: t.provider,
                  lastPrice: new Prisma.Decimal(t.price),
                  priceChange: toDecimal(t.priceChange24h ?? undefined),
                  priceChangePct: toDecimal(t.priceChangePct24h ?? undefined),
                  high24h: toDecimal(t.high24h ?? undefined),
                  low24h: toDecimal(t.low24h ?? undefined),
                  open24h: toDecimal(t.open24h ?? undefined),
                  volumeBase24h: toDecimal(t.volumeBase24h ?? undefined),
                  volumeQuote24h: toDecimal(t.volumeQuote24h ?? undefined),
                  weightedAvgPrice: toDecimal(t.weightedAvgPrice ?? undefined),
                  tradeCount24h: t.tradeCount24h,
                  sourceTimestamp: new Date(t.sourceTimestamp),
                  ingestedAt: new Date(t.ingestedAt),
                },
                update: {
                  lastPrice: new Prisma.Decimal(t.price),
                  priceChange: toDecimal(t.priceChange24h ?? undefined),
                  priceChangePct: toDecimal(t.priceChangePct24h ?? undefined),
                  high24h: toDecimal(t.high24h ?? undefined),
                  low24h: toDecimal(t.low24h ?? undefined),
                  open24h: toDecimal(t.open24h ?? undefined),
                  volumeBase24h: toDecimal(t.volumeBase24h ?? undefined),
                  volumeQuote24h: toDecimal(t.volumeQuote24h ?? undefined),
                  weightedAvgPrice: toDecimal(t.weightedAvgPrice ?? undefined),
                  tradeCount24h: t.tradeCount24h,
                  sourceTimestamp: new Date(t.sourceTimestamp),
                  ingestedAt: new Date(t.ingestedAt),
                },
              }),
            ),
          );
        }

        await this.cache.setTickers(normalized);
        await Promise.all(normalized.slice(0, 100).map((t) => this.cache.setTicker(t)));
        await this.cache.invalidateDerived();
        this.logger.log(`Tickers synced: ${normalized.length} accepted, ${rejected} rejected`);
        return normalized.length;
      });
    } finally {
      this.syncing = false;
    }
  }

  private toNormalized(ticker: ProviderTicker, pair: PairWithAssets, stale: boolean): NormalizedTicker {
    return {
      assetId: pair.baseAssetId,
      symbol: pair.baseAsset.symbol,
      name: pair.baseAsset.name,
      slug: pair.baseAsset.slug,
      logoUrl: pair.baseAsset.logoUrl,
      tradingPairId: pair.id,
      exchangeSlug: pair.exchange.slug,
      exchangeName: pair.exchange.name,
      exchangeSymbol: pair.exchangeSymbol,
      baseAsset: pair.baseAsset.symbol,
      quoteAsset: pair.quoteAsset.symbol,
      price: ticker.lastPrice,
      priceChange24h: ticker.priceChange,
      priceChangePct24h: ticker.priceChangePct,
      priceChangePct1h: null,
      priceChangePct7d: null,
      high24h: ticker.highPrice,
      low24h: ticker.lowPrice,
      open24h: ticker.openPrice,
      weightedAvgPrice: ticker.weightedAvgPrice,
      volumeBase24h: ticker.volumeBase,
      volumeQuote24h: ticker.volumeQuote,
      tradeCount24h: ticker.tradeCount,
      marketCap: null,
      circulatingSupply: null,
      rank: null,
      provider: this.registry.primary.key,
      sourceTimestamp: ticker.sourceTimestamp.toISOString(),
      ingestedAt: new Date().toISOString(),
      freshness: stale ? 'stale' : 'fresh',
      isExchangeSpecific: true,
    };
  }

  /** Stores historical candles for a trading pair (idempotent upsert). */
  async syncCandles(exchangeSymbol: string, interval: CandleIntervalKey, limit = 500): Promise<number> {
    const pair = await this.prisma.tradingPair.findFirst({
      where: { exchangeSymbol: SymbolNormalizer.toExchangeSymbol(exchangeSymbol) },
    });
    if (!pair) throw new Error(`Unknown trading pair: ${exchangeSymbol}`);

    const provider = this.registry.primary;
    const raw = await provider.getHistoricalCandles(pair.exchangeSymbol, interval, { limit });
    const { accepted, rejected } = this.validation.validateCandles(raw);
    if (rejected > 0) this.logger.warn(`Rejected ${rejected} malformed candles for ${exchangeSymbol}`);

    const enumInterval = INTERVAL_ENUM[interval];
    for (const batch of chunk(accepted, 100)) {
      await this.prisma.$transaction(
        batch.map((c) =>
          this.prisma.oHLCVCandle.upsert({
            where: {
              tradingPairId_interval_openTime: {
                tradingPairId: pair.id,
                interval: enumInterval,
                openTime: c.openTime,
              },
            },
            create: {
              tradingPairId: pair.id,
              interval: enumInterval,
              openTime: c.openTime,
              closeTime: c.closeTime,
              open: new Prisma.Decimal(c.open),
              high: new Prisma.Decimal(c.high),
              low: new Prisma.Decimal(c.low),
              close: new Prisma.Decimal(c.close),
              volumeBase: new Prisma.Decimal(c.volumeBase),
              volumeQuote: new Prisma.Decimal(c.volumeQuote),
              tradeCount: c.tradeCount,
              providerKey: provider.key,
            },
            update: {
              closeTime: c.closeTime,
              open: new Prisma.Decimal(c.open),
              high: new Prisma.Decimal(c.high),
              low: new Prisma.Decimal(c.low),
              close: new Prisma.Decimal(c.close),
              volumeBase: new Prisma.Decimal(c.volumeBase),
              volumeQuote: new Prisma.Decimal(c.volumeQuote),
              tradeCount: c.tradeCount,
            },
          }),
        ),
      );
    }
    return accepted.length;
  }

  /** Samples the current price of the most liquid pairs for 1h/24h change history. */
  async snapshotPrices(topN = 100): Promise<number> {
    const tickers = (await this.cache.getTickers()) ?? [];
    const top = [...tickers]
      .sort((a, b) => Number(b.volumeQuote24h ?? 0) - Number(a.volumeQuote24h ?? 0))
      .slice(0, topN);
    if (!top.length) return 0;
    await this.prisma.priceSnapshot.createMany({
      data: top.map((t) => ({
        tradingPairId: t.tradingPairId,
        price: new Prisma.Decimal(t.price),
        providerKey: t.provider,
        sourceTimestamp: new Date(t.sourceTimestamp),
      })),
    });
    return top.length;
  }

  async syncOrderBook(exchangeSymbol: string, limit = 20) {
    const pair = await this.prisma.tradingPair.findFirst({ where: { exchangeSymbol } });
    if (!pair) throw new Error(`Unknown trading pair: ${exchangeSymbol}`);
    const book = await this.registry.primary.getOrderBook(pair.exchangeSymbol, limit);
    return this.prisma.orderBookSnapshot.create({
      data: {
        tradingPairId: pair.id,
        bids: book.bids,
        asks: book.asks,
        lastUpdateId: BigInt(book.lastUpdateId),
        providerKey: this.registry.primary.key,
        sourceTimestamp: book.sourceTimestamp,
      },
    });
  }

  async syncRecentTrades(exchangeSymbol: string, limit = 50) {
    const pair = await this.prisma.tradingPair.findFirst({ where: { exchangeSymbol } });
    if (!pair) throw new Error(`Unknown trading pair: ${exchangeSymbol}`);
    const trades = await this.registry.primary.getRecentTrades(pair.exchangeSymbol, limit);
    if (!trades.length) return 0;
    const result = await this.prisma.recentTrade.createMany({
      data: trades.map((t) => ({
        tradingPairId: pair.id,
        exchangeTradeId: BigInt(t.exchangeTradeId),
        price: new Prisma.Decimal(t.price),
        quantity: new Prisma.Decimal(t.quantity),
        quoteQuantity: toDecimal(t.quoteQuantity),
        isBuyerMaker: t.isBuyerMaker,
        tradedAt: t.tradedAt,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  /**
   * Trending methodology (documented and deterministic):
   *   score = 0.55 * volumeRankPercentile + 0.30 * abs(24h change percentile) + 0.15 * tradeCountPercentile
   * Only Binance-observable inputs are used. No external or invented data.
   */
  async computeTrending(limit = 20): Promise<number> {
    const stats = await this.prisma.marketStatistic.findMany({
      where: { tradingPair: { quoteAsset: { symbol: 'USDT' }, status: 'TRADING' } },
      include: { tradingPair: { include: { baseAsset: true } } },
    });
    if (!stats.length) return 0;

    const vol = stats.map((s) => Number(s.volumeQuote24h ?? 0));
    const change = stats.map((s) => Math.abs(Number(s.priceChangePct ?? 0)));
    const trades = stats.map((s) => s.tradeCount24h ?? 0);
    const percentile = (arr: number[], value: number) => {
      const below = arr.filter((v) => v <= value).length;
      return arr.length ? below / arr.length : 0;
    };

    const scored = stats.map((s) => ({
      assetId: s.tradingPair.baseAssetId,
      score:
        0.55 * percentile(vol, Number(s.volumeQuote24h ?? 0)) +
        0.3 * percentile(change, Math.abs(Number(s.priceChangePct ?? 0))) +
        0.15 * percentile(trades, s.tradeCount24h ?? 0),
    }));

    const bestByAsset = new Map<string, number>();
    for (const row of scored) {
      const current = bestByAsset.get(row.assetId) ?? 0;
      if (row.score > current) bestByAsset.set(row.assetId, row.score);
    }
    const ranked = [...bestByAsset.entries()]
      .map(([assetId, score]) => ({ assetId, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    await this.prisma.trendingScore.deleteMany({});
    await this.prisma.trendingScore.createMany({
      data: ranked.map((r, i) => ({
        assetId: r.assetId,
        score: new Prisma.Decimal(r.score.toFixed(8)),
        volumeRank: i + 1,
        methodology: 'binance-volume-momentum-trades-v1',
      })),
    });
    return ranked.length;
  }

  /** Data-retention: keeps high-volume tables bounded. */
  async runRetention(policy = { snapshotsDays: 7, candlesDays: 730, requestsDays: 90, runsDays: 30 }) {
    const now = Date.now();
    const day = 86_400_000;
    const [snapshots, runs, requests] = await Promise.all([
      this.prisma.priceSnapshot.deleteMany({
        where: { ingestedAt: { lt: new Date(now - policy.snapshotsDays * day) } },
      }),
      this.prisma.collectionRun.deleteMany({
        where: { startedAt: { lt: new Date(now - policy.runsDays * day) } },
      }),
      this.prisma.apiRequestLog.deleteMany({
        where: { createdAt: { lt: new Date(now - policy.requestsDays * day) } },
      }),
    ]);
    return { snapshots: snapshots.count, runs: runs.count, requests: requests.count };
  }
}

type PairWithAssets = Prisma.TradingPairGetPayload<{
  include: { baseAsset: true; quoteAsset: true; exchange: true };
}>;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
