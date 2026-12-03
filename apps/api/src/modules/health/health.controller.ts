import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Full dependency health report' })
  async full() {
    return this.health.report();
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (process only)' })
  live() {
    return { status: 'ok', uptime: process.uptime() };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe (database + cache)' })
  async ready(@Res({ passthrough: true }) res: Response) {
    const report = await this.health.report();
    if (!report.ready) res.status(503);
    return { status: report.ready ? 'ready' : 'not_ready', checks: report.checks };
  }
}
