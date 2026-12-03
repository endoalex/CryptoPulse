import { Injectable, Logger } from '@nestjs/common';
import { ProviderStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ProviderRegistry } from './provider-registry.service';
import { BinanceStreamService } from '../realtime/binance-stream.service';

@Injectable()
export class ProviderHealthService {
  private readonly logger = new Logger(ProviderHealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ProviderRegistry,
    private readonly stream: BinanceStreamService,
  ) {}

  async check(): Promise<{
    provider: string;
    status: ProviderStatus;
    latencyMs: number;
    restOk: boolean;
    wsConnected: boolean;
    wsExpected: boolean;
    error?: string;
  }> {
    const provider = this.registry.primary;
    const ping = await provider.ping();

    const streamStatus = this.stream.status;
    const wsConnected = streamStatus.connected;
    const wsExpected = streamStatus.streams > 0;

    this.logger.warn(
      `WS DIAGNOSTIC: connected=${wsConnected}, ` +
      `streams=${streamStatus.streams}, ` +
      `reconnects=${streamStatus.reconnects}, ` +
      `lastMessageAt=${streamStatus.lastMessageAt}, ` +
      `lastError=${streamStatus.lastError}`,
    );


    let status: ProviderStatus = ProviderStatus.HEALTHY;

    if (!ping.ok) {
      status = ProviderStatus.DOWN;
    } else if (
      ping.latencyMs > 2500 ||
      (wsExpected && !wsConnected)
    ) {
      status = ProviderStatus.DEGRADED;
    }

    await this.prisma.providerHealth.create({
      data: {
        providerKey: provider.key,
        status,
        latencyMs: ping.latencyMs,
        restOk: ping.ok,
        wsConnected,
        error: ping.error?.slice(0, 300),
      },
    });

    if (status !== ProviderStatus.HEALTHY) {
      this.logger.warn(
        `Provider ${provider.key} is ${status}: ${
          ping.error ?? 'degraded latency/websocket'
        }`,
      );
    }

    return {
      provider: provider.key,
      status,
      latencyMs: ping.latencyMs,
      restOk: ping.ok,
      wsConnected,
      wsExpected,
      error: ping.error,
    };
  }
}
