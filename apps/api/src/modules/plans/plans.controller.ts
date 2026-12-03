import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PlansService } from './plans.service';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List public API plans (pricing is stored in PostgreSQL)' })
  async list() {
    const plans = await this.plans.list();
    return {
      data: plans.map((p) => ({
        slug: p.slug,
        name: p.name,
        tier: p.tier,
        description: p.description,
        priceMonthly: p.priceMonthly.toString(),
        priceYearly: p.priceYearly.toString(),
        currency: p.currency,
        monthlyQuota: p.monthlyQuota,
        rateLimitPerMinute: p.rateLimitPerMinute,
        maxApiKeys: p.maxApiKeys,
        historicalDays: p.historicalDays,
        allowWebsocket: p.allowWebsocket,
        wsConcurrentStreams: p.wsConcurrentStreams,
        allowAdvancedStats: p.allowAdvancedStats,
        features: p.features,
      })),
    };
  }

  @Public()
  @Get(':slug')
  async bySlug(@Param('slug') slug: string) {
    const p = await this.plans.bySlug(slug);
    return { slug: p.slug, name: p.name, tier: p.tier, priceMonthly: p.priceMonthly.toString(), monthlyQuota: p.monthlyQuota };
  }
}
