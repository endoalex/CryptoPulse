import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module';
import { BinanceClient } from './binance/binance.client';
import { BinanceProvider } from './binance/binance.provider';
import { ProviderHealthService } from './provider-health.service';
import { ProviderRegistry } from './provider-registry.service';

@Module({
  imports: [RealtimeModule],
  providers: [BinanceClient, BinanceProvider, ProviderRegistry, ProviderHealthService],
  exports: [BinanceClient, BinanceProvider, ProviderRegistry, ProviderHealthService],
})
export class ProvidersModule {}
