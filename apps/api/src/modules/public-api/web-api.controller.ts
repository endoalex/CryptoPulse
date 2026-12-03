import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ThrottlerLikeGuard } from './throttler-like.guard';
import { Public } from '../../common/decorators/public.decorator';
import { MarketQueryService } from '../market/market-query.service';
import { SUPPORTED_INTERVALS } from '../market/market.types';
import { CandleIntervalKey } from '../providers/market-data-provider.interface';

/**
 * First-party endpoints consumed by the CryptoPulse web frontend.
 *
 * These are IP rate-limited and read-only: the browser never talks to Binance
 * directly, and these routes are not part of the commercial API surface.
 */
@Public()
@UseGuards(ThrottlerLikeGuard)
@Controller('web')
export class WebApiController {
  constructor(private readonly market: MarketQueryService) {}

  @Get('overview')
  overview() {
    return this.market.getOverview();
  }

  @Get('coins')
  coins(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: 'asc' | 'desc',
    @Query('quote') quote?: string,
  ) {
    return this.market.listCoins({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
      search,
      sort: (sort as never) ?? 'volume',
      order,
      quote,
    });
  }

  @Get('coins/:slug')
  coin(@Param('slug') slug: string) {
    return this.market.getCoinBySlug(slug);
  }

  @Get('coins/:slug/history')
  history(@Param('slug') slug: string, @Query('period') period = '7D') {
    return this.market.getHistory(slug, period);
  }

  @Get('ohlcv/:symbol')
  ohlcv(
    @Param('symbol') symbol: string,
    @Query('interval') interval: CandleIntervalKey = '1h',
    @Query('limit') limit = '300',
  ) {
    const safe = SUPPORTED_INTERVALS.includes(interval) ? interval : '1h';
    return this.market.getCandles(symbol, safe, Math.min(Number(limit) || 300, 1000));
  }

  @Get('markets')
  markets(@Query('page') page?: string, @Query('limit') limit?: string, @Query('quote') quote?: string) {
    return this.market.getMarkets({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 50, quote });
  }

  @Get('trending')
  trending() {
    return this.market.getTrending();
  }

  @Get('exchanges')
  exchanges() {
    return this.market.getExchanges();
  }

  @Get('exchanges/:slug')
  exchange(@Param('slug') slug: string) {
    return this.market.getExchange(slug);
  }

  @Get('search')
  search(@Query('q') q = '') {
    return this.market.search(q, 10);
  }

  @Get('status')
  status() {
    return this.market.getProviderHealthSummary();
  }
}
