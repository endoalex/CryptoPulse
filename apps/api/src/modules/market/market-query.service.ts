import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CandleInterval, Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { PrismaService } from '../../common/prisma/prisma.service';
import { paginate, Paginated, resolvePagination } from '../../common/utils/pagination';
import { MarketCacheService } from './market-cache.service';
import { CacheKeys, CacheTtl } from './cache-keys';
import { MarketIngestionService } from './market-ingestion.service';
import { NormalizedCandle, NormalizedTicker, PERIOD_TO_INTERVAL, PERIOD_TO_LIMIT } from './market.types';
import { CandleIntervalKey } from '../providers/market-data-provider.interface';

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

export type TickerSort =
  | 'rank'
  | 'price'
  | 'change24h'
  | 'volume'
  | 'name'
  | 'symbol'
  | 'trades';

export interface ListCoinsQuery {
  page?: number;
  limit?: number;
  search?: string;
  sort?: TickerSort;
  order?: 'asc' | 'desc';
  quote?: string;
  minVolume?: number;
  onlyGainers?: boolean;
  onlyLosers?: boolean;
}

const STALE_MS = 5 * 60 * 1000;

@Injectable()
export class MarketQueryService {
  private readonly logger = new Logger(MarketQueryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: MarketCacheService,
    private readonly ingestion: MarketIngestionService,
  ) {}

  // ─────────────────────────── tickers ───────────────────────────

  /** Latest normalized tickers: Redis first, PostgreSQL as the authoritative fallback. */
  async getTickers(options: { quote?: string } = {}): Promise<NormalizedTicker[]> {
    const cached = await this.cache.getTickers();
    let tickers = cached;
    if (!tickers || !tickers.length) {
      tickers = await this.loadTickersFromDb();
      if (tickers.length) await this.cache.setTickers(tickers);
    }
    const quote = options.quote?.toUpperCase();
    const filtered = quote ? tickers.filter((t) => t.quoteAsset === quote) : tickers;
    return filtered.map((t) => ({ ...t, freshness: this.freshness(t.sourceTimestamp) }));
  }

  async loadTickersFromDb(): Promise<NormalizedTicker[]> {
    const rows = await this.prisma.marketStatistic.findMany({
      where: { tradingPair: { status: 'TRADING' } },
      include: {
        tradingPair: { include: { baseAsset: true, quoteAsset: true, exchange: true } },
      },
      orderBy: { volumeQuote24h: 'desc' },
    });
    return rows.map((row) => this.mapRow(row));
  }

  private mapRow(row: StatWithRelations): NormalizedTicker {
    const base = row.tradingPair.baseAsset;
    return {
      assetId: base.id,
      symbol: base.symbol,
      name: base.name,
      slug: base.slug,
      logoUrl: base.logoUrl,
      tradingPairId: row.tradingPairId,
      exchangeSlug: row.tradingPair.exchange.slug,
      exchangeName: row.tradingPair.exchange.name,
      exchangeSymbol: row.tradingPair.exchangeSymbol,
      baseAsset: base.symbol,
      quoteAsset: row.tradingPair.quoteAsset.symbol,
      price: row.lastPrice.toString(),
      priceChange24h: row.priceChange?.toString() ?? null,
      priceChangePct24h: row.priceChangePct?.toString() ?? null,
      priceChangePct1h: null,
      priceChangePct7d: null,
      high24h: row.high24h?.toString() ?? null,
      low24h: row.low24h?.toString() ?? null,
      open24h: row.open24h?.toString() ?? null,
      weightedAvgPrice: row.weightedAvgPrice?.toString() ?? null,
      volumeBase24h: row.volumeBase24h?.toString() ?? null,
      volumeQuote24h: row.volumeQuote24h?.toString() ?? null,
      tradeCount24h: row.tradeCount24h,
      marketCap: null,
      circulatingSupply: null,
      rank: row.rank,
      provider: row.providerKey,
      sourceTimestamp: row.sourceTimestamp.toISOString(),
      ingestedAt: row.ingestedAt.toISOString(),
      freshness: this.freshness(row.sourceTimestamp.toISOString()),
      isExchangeSpecific: true,
    };
  }

  private freshness(sourceTimestamp: string): 'fresh' | 'stale' | 'unknown' {
    const ts = new Date(sourceTimestamp).getTime();
    if (!ts || Number.isNaN(ts)) return 'unknown';
    return Date.now() - ts > STALE_MS ? 'stale' : 'fresh';
  }

  /** Adds 1h (from price snapshots) and 7d (from daily candles) change windows. */
  async attachChangeWindows(tickers: NormalizedTicker[]): Promise<NormalizedTicker[]> {
    if (!tickers.length) return tickers;
    const pairIds = tickers.map((t) => t.tradingPairId);
    const now = Date.now();

    const [snapshots, dailyCandles] = await Promise.all([
      this.prisma.priceSnapshot.findMany({
        where: {
          tradingPairId: { in: pairIds },
          ingestedAt: { gte: new Date(now - 80 * 60 * 1000), lte: new Date(now - 45 * 60 * 1000) },
        },
        orderBy: { ingestedAt: 'asc' },
        select: { tradingPairId: true, price: true, ingestedAt: true },
      }),
      this.prisma.oHLCVCandle.findMany({
        where: {
          tradingPairId: { in: pairIds },
          interval: 'D1',
          openTime: { gte: new Date(now - 9 * 86_400_000) },
        },
        orderBy: { openTime: 'asc' },
        select: { tradingPairId: true, openTime: true, close: true },
      }),
    ]);

    const hourBase = new Map<string, Decimal>();
    for (const s of snapshots) {
      if (!hourBase.has(s.tradingPairId)) hourBase.set(s.tradingPairId, new Decimal(s.price.toString()));
    }
    const weekBase = new Map<string, { price: Decimal; at: number }>();
    for (const c of dailyCandles) {
      const existing = weekBase.get(c.tradingPairId);
      const age = now - c.openTime.getTime();
      if (!existing || Math.abs(age - 7 * 86_400_000) < Math.abs(existing.at - 7 * 86_400_000)) {
        weekBase.set(c.tradingPairId, { price: new Decimal(c.close.toString()), at: age });
      }
    }

    return tickers.map((t) => {
      const current = new Decimal(t.price);
      const h1 = hourBase.get(t.tradingPairId);
      const d7 = weekBase.get(t.tradingPairId);
      const pct = (base?: Decimal | null) => {
        if (!base || base.isZero()) return null;
        return current.minus(base).dividedBy(base).times(100).toFixed(4);
      };
      return { ...t, priceChangePct1h: pct(h1), priceChangePct7d: pct(d7?.price) };
    });
  }

  // ─────────────────────────── coins ───────────────────────────

  async listCoins(query: ListCoinsQuery): Promise<Paginated<NormalizedTicker>> {
    const { page, limit, skip, take } = resolvePagination(query);
    const all = await this.getTickers({ quote: query.quote ?? 'USDT' });
    const withWindows = await this.attachChangeWindows(all);

    let rows = withWindows;
    if (query.search) {
      const q = query.search.trim().toLowerCase();
      rows = rows.filter(
        (r) => r.symbol.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.slug.includes(q),
      );
    }
    if (query.minVolume) rows = rows.filter((r) => Number(r.volumeQuote24h ?? 0) >= query.minVolume!);
    if (query.onlyGainers) rows = rows.filter((r) => Number(r.priceChangePct24h ?? 0) > 0);
    if (query.onlyLosers) rows = rows.filter((r) => Number(r.priceChangePct24h ?? 0) < 0);

    const sort = query.sort ?? 'volume';
    const dir = query.order ?? (sort === 'name' || sort === 'symbol' ? 'asc' : 'desc');
    const numeric: Record<string, (r: NormalizedTicker) => number> = {
      price: (r) => Number(r.price),
      change24h: (r) => Number(r.priceChangePct24h ?? 0),
      volume: (r) => Number(r.volumeQuote24h ?? 0),
      trades: (r) => r.tradeCount24h ?? 0,
      rank: (r) => Number(r.volumeQuote24h ?? 0),
    };
    rows = [...rows].sort((a, b) => {
      if (sort === 'name') return dir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      if (sort === 'symbol') return dir === 'asc' ? a.symbol.localeCompare(b.symbol) : b.symbol.localeCompare(a.symbol);
      const fn = numeric[sort] ?? numeric.volume;
      return dir === 'asc' ? fn(a) - fn(b) : fn(b) - fn(a);
    });

    // Rank by 24h quote volume over the unfiltered tracked universe.
    const rankMap = new Map<string, number>();
    [...withWindows]
      .sort((a, b) => Number(b.volumeQuote24h ?? 0) - Number(a.volumeQuote24h ?? 0))
      .forEach((r, i) => rankMap.set(r.tradingPairId, i + 1));
    rows = rows.map((r) => ({ ...r, rank: rankMap.get(r.tradingPairId) ?? null }));

    return paginate(rows.slice(skip, skip + take), rows.length, page, limit);
  }

  async getCoinBySlug(slug: string) {
    const cacheKey = CacheKeys.coin(slug.toLowerCase());
    const cached = await this.cache.getJson<unknown>(cacheKey);
    if (cached) return cached;

    const asset = await this.prisma.asset.findUnique({
      where: { slug: slug.toLowerCase() },
      include: {
        basePairs: {
          where: { status: 'TRADING' },
          include: { quoteAsset: true, exchange: true, statistics: true },
        },
      },
    });
    if (!asset) throw new NotFoundException(`Coin "${slug}" not found`);

    const preferred =
      asset.basePairs.find((p) => p.quoteAsset.symbol === 'USDT') ?? asset.basePairs[0] ?? null;
    const tickers = await this.attachChangeWindows(
      asset.basePairs.map((p) => {
        const stat = p.statistics[0];
        return {
          assetId: asset.id,
          symbol: asset.symbol,
          name: asset.name,
          slug: asset.slug,
          logoUrl: asset.logoUrl,
          tradingPairId: p.id,
          exchangeSlug: p.exchange.slug,
          exchangeName: p.exchange.name,
          exchangeSymbol: p.exchangeSymbol,
          baseAsset: asset.symbol,
          quoteAsset: p.quoteAsset.symbol,
          price: stat ? stat.lastPrice.toString() : '0',
          priceChange24h: stat?.priceChange?.toString() ?? null,
          priceChangePct24h: stat?.priceChangePct?.toString() ?? null,
          priceChangePct1h: null,
          priceChangePct7d: null,
          high24h: stat?.high24h?.toString() ?? null,
          low24h: stat?.low24h?.toString() ?? null,
          open24h: stat?.open24h?.toString() ?? null,
          weightedAvgPrice: stat?.weightedAvgPrice?.toString() ?? null,
          volumeBase24h: stat?.volumeBase24h?.toString() ?? null,
          volumeQuote24h: stat?.volumeQuote24h?.toString() ?? null,
          tradeCount24h: stat?.tradeCount24h ?? null,
          marketCap: null,
          circulatingSupply: null,
          rank: stat?.rank ?? null,
          provider: stat?.providerKey ?? 'binance',
          sourceTimestamp: (stat?.sourceTimestamp ?? new Date()).toISOString(),
          ingestedAt: (stat?.ingestedAt ?? new Date()).toISOString(),
          freshness: this.freshness((stat?.sourceTimestamp ?? new Date()).toISOString()),
          isExchangeSpecific: true as const,
        };
      }),
    );

    const payload = {
      id: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      slug: asset.slug,
      logoUrl: asset.logoUrl,
      description: asset.description,
      websiteUrl: asset.websiteUrl,
      metadataSource: asset.metadataSource,
      metadataUpdatedAt: asset.metadataUpdatedAt,
      isStablecoin: asset.isStablecoin,
      marketCap: null,
      circulatingSupply: null,
      dominance: null,
      primary: tickers.find((t) => t.tradingPairId === preferred?.id) ?? tickers[0] ?? null,
      tradingPairs: tickers,
      provider: 'binance',
      exchangeSpecific: true,
      disclosure:
        'Prices are Binance Spot market prices for the listed trading pairs, not a global or volume-weighted cross-exchange price. Market capitalisation, circulating supply and dominance are not provided by Binance and are therefore unavailable.',
    };
    await this.cache.setJson(cacheKey, payload, CacheTtl.coinSeconds);
    return payload;
  }

  // ─────────────────────────── candles ───────────────────────────

  async getCandles(
    symbol: string,
    interval: CandleIntervalKey,
    limit = 200,
    options: { readThrough?: boolean } = { readThrough: true },
  ): Promise<{ symbol: string; interval: CandleIntervalKey; provider: string; candles: NormalizedCandle[]; truncated: boolean }> {
    const exchangeSymbol = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const pair = await this.prisma.tradingPair.findFirst({ where: { exchangeSymbol } });
    if (!pair) throw new NotFoundException(`Unknown trading pair: ${symbol}`);

    const enumInterval = INTERVAL_ENUM[interval];
    let rows = await this.prisma.oHLCVCandle.findMany({
      where: { tradingPairId: pair.id, interval: enumInterval },
      orderBy: { openTime: 'desc' },
      take: limit,
    });

    const needsFetch =
      options.readThrough !== false &&
      (rows.length === 0 || Date.now() - rows[0].openTime.getTime() > 5 * 60 * 1000);

    if (needsFetch) {
      try {
        await this.ingestion.syncCandles(exchangeSymbol, interval, Math.min(Math.max(limit, 100), 1000));
        rows = await this.prisma.oHLCVCandle.findMany({
          where: { tradingPairId: pair.id, interval: enumInterval },
          orderBy: { openTime: 'desc' },
          take: limit,
        });
      } catch (err) {
        this.logger.warn(`Candle read-through failed for ${exchangeSymbol} ${interval}: ${(err as Error).message}`);
      }
    }

    const candles = rows
      .slice()
      .reverse()
      .map((c) => ({
        openTime: c.openTime.toISOString(),
        closeTime: c.closeTime.toISOString(),
        open: c.open.toString(),
        high: c.high.toString(),
        low: c.low.toString(),
        close: c.close.toString(),
        volumeBase: c.volumeBase.toString(),
        volumeQuote: c.volumeQuote.toString(),
        tradeCount: c.tradeCount,
      }));

    return {
      symbol: exchangeSymbol,
      interval,
      provider: 'binance',
      candles,
      truncated: rows.length >= limit,
    };
  }

  async getHistory(slug: string, period: string) {
    const key = period.toUpperCase();
    const interval = PERIOD_TO_INTERVAL[key] ?? '1d';
    const limit = PERIOD_TO_LIMIT[key] ?? 365;
    const asset = await this.prisma.asset.findUnique({ where: { slug: slug.toLowerCase() } });
    if (!asset) throw new NotFoundException(`Coin "${slug}" not found`);
    const pair = await this.prisma.tradingPair.findFirst({
      where: { baseAssetId: asset.id, quoteAsset: { symbol: 'USDT' }, status: 'TRADING' },
    });
    if (!pair) throw new NotFoundException(`No Binance USDT market for ${asset.symbol}`);
    const result = await this.getCandles(pair.exchangeSymbol, interval, limit);
    return { ...result, slug: asset.slug, period: key, quoteAsset: 'USDT' };
  }

  // ─────────────────────────── markets / exchanges ───────────────────────────

  async getMarkets(query: ListCoinsQuery) {
    const coins = await this.listCoins({ ...query, quote: query.quote ?? 'USDT' });
    return {
      ...coins,
      data: coins.data.map((c) => ({
        exchange: c.exchangeSlug,
        exchangeName: c.exchangeName,
        pair: c.exchangeSymbol,
        base: c.baseAsset,
        quote: c.quoteAsset,
        price: c.price,
        change24h: c.priceChangePct24h,
        volume24h: c.volumeQuote24h,
        trades24h: c.tradeCount24h,
        status: 'TRADING',
        provider: c.provider,
        sourceTimestamp: c.sourceTimestamp,
        freshness: c.freshness,
      })),
    };
  }

  async getExchanges() {
    const cached = await this.cache.getJson<unknown[]>(CacheKeys.exchanges);
    if (cached) return cached;
    const exchanges = await this.prisma.exchange.findMany({
      include: { _count: { select: { tradingPairs: true } } },
      orderBy: { name: 'asc' },
    });
    const payload = await Promise.all(
      exchanges.map(async (e) => {
        const pairs = await this.prisma.tradingPair.findMany({
          where: { exchangeId: e.id, status: 'TRADING' },
          include: { baseAsset: true, quoteAsset: true, statistics: true },
        });
        const volume = pairs.reduce(
          (acc, p) => acc.plus(new Decimal(p.statistics[0]?.volumeQuote24h?.toString() ?? '0')),
          new Decimal(0),
        );
        return {
          id: e.id,
          slug: e.slug,
          name: e.name,
          status: e.status,
          country: e.country,
          websiteUrl: e.websiteUrl,
          isEnabled: e.isEnabled,
          providerKey: e.providerKey,
          tradingPairs: pairs.length,
          trackedPairs: e._count.tradingPairs,
          baseAssets: new Set(pairs.map((p) => p.baseAsset.symbol)).size,
          quoteAssets: [...new Set(pairs.map((p) => p.quoteAsset.symbol))],
          volume24hQuote: volume.toFixed(2),
          volumeCurrency: 'USDT',
          dataProvenance: `${e.name} Spot public market data`,
        };
      }),
    );
    await this.cache.setJson(CacheKeys.exchanges, payload, CacheTtl.exchangesSeconds);
    return payload;
  }

  async getExchange(slug: string) {
    const exchange = await this.prisma.exchange.findUnique({
      where: { slug },
      include: {
        tradingPairs: {
          where: { status: 'TRADING' },
          include: { baseAsset: true, quoteAsset: true, statistics: true },
          take: 500,
        },
      },
    });
    if (!exchange) throw new NotFoundException(`Exchange "${slug}" not found`);
    const pairs = exchange.tradingPairs
      .filter((p) => p.statistics.length)
      .sort((a, b) => Number(b.statistics[0].volumeQuote24h ?? 0) - Number(a.statistics[0].volumeQuote24h ?? 0));
    return {
      id: exchange.id,
      slug: exchange.slug,
      name: exchange.name,
      status: exchange.status,
      country: exchange.country,
      websiteUrl: exchange.websiteUrl,
      isEnabled: exchange.isEnabled,
      providerKey: exchange.providerKey,
      tradingPairs: pairs.length,
      quoteAssets: [...new Set(pairs.map((p) => p.quoteAsset.symbol))],
      baseAssets: [...new Set(pairs.map((p) => p.baseAsset.symbol))].slice(0, 200),
      pairs: pairs.slice(0, 100).map((p) => ({
        pair: p.exchangeSymbol,
        base: p.baseAsset.symbol,
        quote: p.quoteAsset.symbol,
        price: p.statistics[0].lastPrice.toString(),
        change24h: p.statistics[0].priceChangePct?.toString() ?? null,
        volume24h: p.statistics[0].volumeQuote24h?.toString() ?? null,
        status: p.status,
      })),
    };
  }

  // ─────────────────────────── trending / search / overview ───────────────────────────

  async getTrending() {
    const cached = await this.cache.getJson<unknown>(CacheKeys.trending);
    if (cached) return cached;
    const rows = await this.prisma.trendingScore.findMany({
      include: { asset: { include: { basePairs: { include: { statistics: true, quoteAsset: true } } } } },
      orderBy: { score: 'desc' },
      take: 20,
    });
    let items: Array<Record<string, unknown>>;
    if (rows.length) {
      items = rows.map((r) => {
        const usdt = r.asset.basePairs.find((p) => p.quoteAsset.symbol === 'USDT');
        const stat = usdt?.statistics[0];
        return {
          symbol: r.asset.symbol,
          name: r.asset.name,
          slug: r.asset.slug,
          logoUrl: r.asset.logoUrl,
          price: stat?.lastPrice.toString() ?? null,
          change24h: stat?.priceChangePct?.toString() ?? null,
          volume24h: stat?.volumeQuote24h?.toString() ?? null,
          score: r.score.toString(),
          methodology: r.methodology,
        };
      });
    } else {
      // Fallback ordering by Binance 24h quote volume until the trending job runs.
      const tickers = await this.getTickers({ quote: 'USDT' });
      items = tickers
        .sort((a, b) => Number(b.volumeQuote24h ?? 0) - Number(a.volumeQuote24h ?? 0))
        .slice(0, 20)
        .map((t) => ({
          symbol: t.symbol,
          name: t.name,
          slug: t.slug,
          logoUrl: t.logoUrl,
          price: t.price,
          change24h: t.priceChangePct24h,
          volume24h: t.volumeQuote24h,
          score: null,
          methodology: 'binance-24h-quote-volume-v1 (trending job pending)',
        }));
    }
    const payload = {
      items,
      methodology:
        'Trending combines Binance 24h quote volume (55%), absolute 24h price change (30%) and trade count (15%), each converted to a percentile rank across tracked USDT pairs.',
      provider: 'binance',
    };
    await this.cache.setJson(CacheKeys.trending, payload, CacheTtl.trendingSeconds);
    return payload;
  }

  async search(q: string, limit = 10) {
    const query = q.trim().toLowerCase();
    if (!query) return { data: [] };
    const cacheKey = CacheKeys.search(query);
    const cached = await this.cache.getJson<unknown>(cacheKey);
    if (cached) return cached;
    const tickers = await this.getTickers({ quote: 'USDT' });
    const matches = tickers
      .filter((t) => t.symbol.toLowerCase().includes(query) || t.name.toLowerCase().includes(query))
      .sort((a, b) => {
        const aExact = a.symbol.toLowerCase() === query ? 0 : 1;
        const bExact = b.symbol.toLowerCase() === query ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return Number(b.volumeQuote24h ?? 0) - Number(a.volumeQuote24h ?? 0);
      })
      .slice(0, limit)
      .map((t) => ({
        symbol: t.symbol,
        name: t.name,
        slug: t.slug,
        logoUrl: t.logoUrl,
        price: t.price,
        change24h: t.priceChangePct24h,
        exchange: t.exchangeSlug,
        pair: t.exchangeSymbol,
      }));
    const payload = { data: matches, provider: 'binance' };
    await this.cache.setJson(cacheKey, payload, CacheTtl.searchSeconds);
    return payload;
  }

  async getOverview() {
    const cached = await this.cache.getJson<unknown>(CacheKeys.overview);
    if (cached) return cached;
    const tickers = await this.getTickers({ quote: 'USDT' });
    if (!tickers.length) {
      return {
        available: false,
        reason: 'No market data has been ingested yet. Run the market synchronisation job.',
        provider: 'binance',
      };
    }
    const withWindows = await this.attachChangeWindows(tickers);
    const byVolume = [...withWindows].sort((a, b) => Number(b.volumeQuote24h ?? 0) - Number(a.volumeQuote24h ?? 0));
    const totalVolume = byVolume.reduce((acc, t) => acc.plus(new Decimal(t.volumeQuote24h ?? '0')), new Decimal(0));
    const pick = (symbol: string) => withWindows.find((t) => t.symbol === symbol) ?? null;
    const gainers = [...withWindows]
      .filter((t) => t.priceChangePct24h !== null)
      .sort((a, b) => Number(b.priceChangePct24h) - Number(a.priceChangePct24h))
      .slice(0, 6);
    const losers = [...withWindows]
      .filter((t) => t.priceChangePct24h !== null)
      .sort((a, b) => Number(a.priceChangePct24h) - Number(b.priceChangePct24h))
      .slice(0, 6);

    const payload = {
      available: true,
      provider: 'binance',
      exchange: 'binance',
      exchangeSpecific: true,
      trackedPairs: withWindows.length,
      trackedAssets: new Set(withWindows.map((t) => t.assetId)).size,
      // Aggregate of Binance Spot USDT pairs only — NOT global market volume.
      binanceQuoteVolume24h: totalVolume.toFixed(2),
      volumeCurrency: 'USDT',
      marketCap: null,
      btcDominance: null,
      ethDominance: null,
      globalVolume: null,
      bitcoin: pick('BTC'),
      ethereum: pick('ETH'),
      topGainers: gainers,
      topLosers: losers,
      mostTraded: byVolume.slice(0, 6),
      lastUpdated: new Date().toISOString(),
      disclosure:
        'All figures are derived from Binance Spot public market data. Binance does not publish market capitalisation, circulating supply, dominance or global cross-exchange volume, so those fields are null rather than estimated.',
    };
    await this.cache.setJson(CacheKeys.overview, payload, CacheTtl.overviewSeconds);
    return payload;
  }

  async getProviderHealthSummary() {
    const last = await this.prisma.providerHealth.findFirst({
      where: { providerKey: 'binance' },
      orderBy: { checkedAt: 'desc' },
    });
    const latestStat = await this.prisma.marketStatistic.findFirst({ orderBy: { ingestedAt: 'desc' } });
    const ageMs = latestStat ? Date.now() - latestStat.ingestedAt.getTime() : null;
    return {
      provider: 'binance',
      status: last?.status ?? 'DOWN',
      restOk: last?.restOk ?? false,
      wsConnected: last?.wsConnected ?? false,
      latencyMs: last?.latencyMs ?? null,
      checkedAt: last?.checkedAt ?? null,
      dataAgeMs: ageMs,
      latestIngestedAt: latestStat?.ingestedAt ?? null,
      dataFresh: ageMs !== null && ageMs < STALE_MS,
      error: last?.error ?? null,
    };
  }
}

type StatWithRelations = Prisma.MarketStatisticGetPayload<{
  include: { tradingPair: { include: { baseAsset: true; quoteAsset: true; exchange: true } } };
}>;
