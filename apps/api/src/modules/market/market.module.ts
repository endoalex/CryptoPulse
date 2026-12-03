import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { MarketCacheService } from './market-cache.service';
import { MarketIngestionService } from './market-ingestion.service';
import { MarketQueryService } from './market-query.service';
import { MarketValidationService } from './market-validation.service';
import { MetadataService } from './metadata.service';
import { MarketController } from './market.controller';

@Module({
  imports: [ProvidersModule],
  controllers: [MarketController],
  providers: [
    MarketCacheService,
    MarketValidationService,
    MetadataService,
    MarketIngestionService,
    MarketQueryService,
  ],
  exports: [MarketCacheService, MarketIngestionService, MarketQueryService, MarketValidationService],
})
export class MarketModule {}
