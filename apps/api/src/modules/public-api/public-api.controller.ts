import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyCtx, ApiKeyContext } from '../../common/decorators/api-key-ctx.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { RateLimitGuard } from '../api-keys/rate-limit.guard';
import { UsageInterceptor } from '../usage/usage.interceptor';
import { MarketQueryService } from '../market/market-query.service';
import { MarketIngestionService } from '../market/market-ingestion.service';
import { SUPPORTED_INTERVALS } from '../market/market.types';
import { CandleIntervalKey } from '../providers/market-data-provider.interface';

const PERIOD_DAYS: Record<string, number> = {
  '1H': 1,
  '24H': 1,
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '1Y': 365,
  ALL: 3650,
};

@ApiTags('public-api-v1')
@ApiSecurity('api-key')
@ApiHeader({
  name: 'X-API-Key',
  description: 'CryptoPulse API key. Alternative: Authorization: Bearer <key>',
  required: true,
})
@Public()
@UseGuards(ApiKeyGuard, RateLimitGuard)
@UseInterceptors(UsageInterceptor)
@Controller('v1')
export class PublicApiController {
  constructor(
    private readonly market: MarketQueryService,
    private readonly ingestion: MarketIngestionService,
  ) {}

  private guardPeriod(period: string, ctx: ApiKeyContext) {
    const days = PERIOD_DAYS[period.toUpperCase()] ?? 7;
    if (days > ctx.historicalDays) {
      throw new ForbiddenException({
        code: 'PLAN_HISTORICAL_LIMIT',
        message: `The ${ctx.planSlug} plan allows up to ${ctx.historicalDays} days of history. Upgrade to access ${period}.`,
        details: { requestedPeriod: period, allowedDays: ctx.historicalDays },
      });
    }
  }

  @Get('coins')
  @ApiOperation({ summary: 'List tracked assets with Binance 24h statistics' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'sort', required: false, enum: ['rank', 'price', 'change24h', 'volume', 'name', 'symbol', 'trades'] })
  @ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({ name: 'quote', required: false })
  async coins(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: 'asc' | 'desc',
    @Query('quote') quote?: string,
  ) {
    const result = await this.market.listCoins({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      search,
      sort: (sort as never) ?? 'volume',
      order,
      quote,
    });
    return {
      ...result,
      provider: 'binance',
      exchangeSpecific: true,
      unavailable: { marketCap: 'Binance does not provide market capitalisation', circulatingSupply: 'not provided by Binance' },
    };
  }

  @Get('coins/:id')
  @ApiOperation({ summary: 'Single asset detail by slug or symbol' })
  async coin(@Param('id') id: string) {
    const coin = await this.market.getCoinBySlug(id.toLowerCase());
    return coin;
  }

  @Get('assets')
  @ApiOperation({ summary: 'Canonical asset registry (no prices)' })
  async assets(@Query('page') page?: string, @Query('limit') limit?: string) {
    const result = await this.market.listCoins({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 100 });
    return {
      data: result.data.map((c) => ({
        id: c.assetId,
        symbol: c.symbol,
        name: c.name,
        slug: c.slug,
        isStablecoin: ['USDT', 'USDC', 'FDUSD', 'TUSD', 'DAI'].includes(c.symbol),
      })),
      meta: result.meta,
    };
  }

  @Get('prices')
  @ApiOperation({ summary: 'Latest price for every tracked Binance USDT pair' })
  async prices(@Query('quote') quote?: string) {
    const tickers = await this.market.getTickers({ quote: quote ?? 'USDT' });
    return {
      provider: 'binance',
      exchangeSpecific: true,
      quote: (quote ?? 'USDT').toUpperCase(),
      data: tickers.map((t) => ({
        symbol: t.symbol,
        pair: t.exchangeSymbol,
        price: t.price,
        quoteAsset: t.quoteAsset,
        change24h: t.priceChangePct24h,
        sourceTimestamp: t.sourceTimestamp,
        freshness: t.freshness,
      })),
    };
  }

  @Get('prices/:symbol')
  @ApiOperation({ summary: 'Latest price for one asset (USDT market by default)' })
  async price(@Param('symbol') symbol: string, @Query('quote') quote = 'USDT') {
    const tickers = await this.market.getTickers({ quote });
    const match =
      tickers.find((t) => t.symbol === symbol.toUpperCase()) ??
      tickers.find((t) => t.exchangeSymbol === symbol.toUpperCase());
    if (!match) throw new NotFoundException(`No ${quote} market for "${symbol}"`);
    return {
      provider: 'binance',
      exchangeSpecific: true,
      symbol: match.symbol,
      pair: match.exchangeSymbol,
      price: match.price,
      change24h: match.priceChangePct24h,
      high24h: match.high24h,
      low24h: match.low24h,
      volume24hQuote: match.volumeQuote24h,
      sourceTimestamp: match.sourceTimestamp,
      freshness: match.freshness,
    };
  }

  @Get('tickers')
  @ApiOperation({ summary: 'Full 24h ticker statistics' })
  async tickers(@Query('quote') quote?: string, @Query('limit') limit?: string) {
    const tickers = await this.market.getTickers({ quote: quote ?? 'USDT' });
    const sliced = limit ? tickers.slice(0, Math.min(Number(limit), 500)) : tickers;
    return { provider: 'binance', exchangeSpecific: true, data: sliced };
  }

  @Get('markets')
  @ApiOperation({ summary: 'Trading pairs with price, volume and status' })
  async markets(@Query('page') page?: string, @Query('limit') limit?: string, @Query('quote') quote?: string) {
    return this.market.getMarkets({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 50, quote });
  }

  @Get('markets/:pair/orderbook')
  @ApiOperation({ summary: 'Order book snapshot (PRO and above)' })
  async orderbook(@Param('pair') pair: string, @ApiKeyCtx() ctx: ApiKeyContext) {
    if (!ctx.allowAdvancedStats) {
      throw new ForbiddenException({ code: 'PLAN_FEATURE_LOCKED', message: 'Order book access requires the PRO plan or above.' });
    }
    const book = await this.ingestion.syncOrderBook(pair.toUpperCase());
    return {
      provider: 'binance',
      exchangeSpecific: true,
      pair,
      lastUpdateId: book.lastUpdateId.toString(),
      bids: book.bids,
      asks: book.asks,
      sourceTimestamp: book.sourceTimestamp,
    };
  }

  @Get('markets/:pair/trades')
  @ApiOperation({ summary: 'Recent trades (PRO and above)' })
  async trades(@Param('pair') pair: string, @ApiKeyCtx() ctx: ApiKeyContext) {
    if (!ctx.allowAdvancedStats) {
      throw new ForbiddenException({ code: 'PLAN_FEATURE_LOCKED', message: 'Recent trades require the PRO plan or above.' });
    }
    const count = await this.ingestion.syncRecentTrades(pair.toUpperCase());
    return { provider: 'binance', exchangeSpecific: true, pair, ingested: count };
  }

  @Get('trending')
  @ApiOperation({ summary: 'Trending assets (documented Binance-only methodology)' })
  async trending() {
    return this.market.getTrending();
  }

  @Get('history/:coin')
  @ApiOperation({ summary: 'Historical candles for an asset (period-gated by plan)' })
  @ApiQuery({ name: 'period', required: false, enum: ['1H', '24H', '7D', '30D', '90D', '1Y', 'ALL'] })
  async history(
    @Param('coin') coin: string,
    @ApiKeyCtx() ctx: ApiKeyContext,
    @Query('period') period = '7D',
  ) {
    this.guardPeriod(period, ctx);
    return this.market.getHistory(coin, period);
  }

  @Get('ohlcv/:symbol')
  @ApiOperation({ summary: 'OHLCV candles for an exchange symbol' })
  @ApiQuery({ name: 'interval', required: false, enum: SUPPORTED_INTERVALS })
  @ApiQuery({ name: 'limit', required: false })
  async ohlcv(
    @Param('symbol') symbol: string,
    @ApiKeyCtx() ctx: ApiKeyContext,
    @Query('interval') interval: CandleIntervalKey = '1h',
    @Query('limit') limit = '200',
  ) {
    if (!SUPPORTED_INTERVALS.includes(interval)) {
      throw new NotFoundException(`Unsupported interval "${interval}"`);
    }
    const requested = Math.min(Number(limit) || 200, 1000);
    const allowedDays = ctx.historicalDays;
    const perDay: Record<string, number> = { '1m': 1440, '5m': 288, '15m': 96, '30m': 48, '1h': 24, '4h': 6, '1d': 1, '1w': 1 / 7 };
    if (requested / (perDay[interval] || 24) > allowedDays) {
      throw new ForbiddenException({
        code: 'PLAN_HISTORICAL_LIMIT',
        message: `The ${ctx.planSlug} plan allows ${allowedDays} days of history at ${interval} resolution.`,
      });
    }
    return this.market.getCandles(symbol, interval, requested);
  }

  @Get('exchanges')
  @ApiOperation({ summary: 'Exchange directory (Binance is the only active venue)' })
  async exchanges() {
    return { data: await this.market.getExchanges(), provider: 'binance' };
  }

  @Get('exchanges/:id')
  @ApiOperation({ summary: 'Exchange detail with trading pairs' })
  async exchange(@Param('id') id: string) {
    return this.market.getExchange(id);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search tracked assets by symbol or name' })
  async search(@Query('q') q = '', @Query('limit') limit = '10') {
    return this.market.search(q, Math.min(Number(limit) || 10, 50));
  }
}
