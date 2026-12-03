import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { MarketModule } from '../market/market.module';
import { UsageModule } from '../usage/usage.module';
import { PublicApiController } from './public-api.controller';
import { ThrottlerLikeGuard } from './throttler-like.guard';
import { WebApiController } from './web-api.controller';

@Module({
  imports: [MarketModule, ApiKeysModule, UsageModule],
  controllers: [PublicApiController, WebApiController],
  providers: [ThrottlerLikeGuard],
})
export class PublicApiModule {}
