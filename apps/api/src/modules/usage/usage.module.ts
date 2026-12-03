import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../api-keys/rate-limit.guard';
import { UsageController } from './usage.controller';
import { UsageInterceptor } from './usage.interceptor';
import { UsageService } from './usage.service';

@Module({
  controllers: [UsageController],
  providers: [UsageService, RateLimitGuard, UsageInterceptor],
  exports: [UsageService, RateLimitGuard, UsageInterceptor],
})
export class UsageModule {}
