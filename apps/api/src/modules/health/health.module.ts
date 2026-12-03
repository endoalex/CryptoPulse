import { Module } from '@nestjs/common';
import { MarketModule } from '../market/market.module';
import { ProvidersModule } from '../providers/providers.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [ProvidersModule, RealtimeModule, MarketModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
