import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MarketIngestionService } from './market-ingestion.service';
import { MarketQueryService } from './market-query.service';

@ApiTags('market-admin')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('market')
export class MarketController {
  constructor(
    private readonly ingestion: MarketIngestionService,
    private readonly market: MarketQueryService,
  ) {}

  @Get('status')
  status() {
    return this.market.getProviderHealthSummary();
  }

  @Get('overview')
  overview() {
    return this.market.getOverview();
  }

  @Roles(RoleName.ADMIN, RoleName.SUPERADMIN)
  @Post('sync/exchange-info')
  async syncExchangeInfo() {
    const pairs = await this.ingestion.syncExchangeInfo();
    return { ok: true, pairs };
  }

  @Roles(RoleName.ADMIN, RoleName.SUPERADMIN)
  @Post('sync/tickers')
  async syncTickers() {
    const count = await this.ingestion.syncTickers();
    return { ok: true, tickers: count };
  }

  @Roles(RoleName.ADMIN, RoleName.SUPERADMIN)
  @Post('sync/trending')
  async syncTrending() {
    const count = await this.ingestion.computeTrending();
    return { ok: true, trending: count };
  }
}
