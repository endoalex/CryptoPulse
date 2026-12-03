import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { BinanceStreamService } from './binance-stream.service';
import { KlineStreamEvent, TickerStreamEvent } from '../providers/market-data-provider.interface';

const MAX_SYMBOLS_ANONYMOUS = 5;
const MAX_SYMBOLS_AUTHENTICATED = 25;

interface SubscribePayload {
  symbols?: string[];
  channels?: Array<'ticker' | 'kline'>;
  interval?: string;
}

/**
 * CryptoPulse realtime gateway.
 *
 * Clients subscribe to trading-pair rooms; the gateway fans out normalized events
 * from the single shared Binance stream. No client ever talks to Binance directly.
 */
@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: true, credentials: true },
  transports: ['websocket', 'polling'],
})
export class MarketGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  private readonly logger = new Logger(MarketGateway.name);

  @WebSocketServer()
  server!: Server;

  private readonly socketState = new Map<string, { symbols: Set<string>; interval: string }>();
  private readonly tickerListener = (event: TickerStreamEvent) => this.broadcastTicker(event);
  private readonly klineListener = (event: KlineStreamEvent) => this.broadcastKline(event);
  private readonly statusListener = (status: unknown) => {
    this.server?.emit('provider:status', { provider: 'binance', ...(status as object) });
  };

  constructor(private readonly stream: BinanceStreamService) {
    this.stream.on('ticker', this.tickerListener);
    this.stream.on('kline', this.klineListener);
    this.stream.on('status', this.statusListener);
  }

  onModuleDestroy() {
    this.stream.off('ticker', this.tickerListener);
    this.stream.off('kline', this.klineListener);
    this.stream.off('status', this.statusListener);
  }

  handleConnection(client: Socket) {
    this.socketState.set(client.id, { symbols: new Set(), interval: '1m' });
    client.emit('connected', {
      provider: 'binance',
      exchangeSpecific: true,
      limits: { anonymousSymbols: MAX_SYMBOLS_ANONYMOUS },
      status: this.stream.status,
    });
  }

  handleDisconnect(client: Socket) {
    const state = this.socketState.get(client.id);
    if (state) {
      state.symbols.forEach((s) => {
        this.stream.unsubscribeTicker(s);
        this.stream.unsubscribeKline(s, state.interval);
      });
    }
    this.socketState.delete(client.id);
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(@ConnectedSocket() client: Socket, @MessageBody() payload: SubscribePayload) {
    const state = this.socketState.get(client.id) ?? { symbols: new Set<string>(), interval: '1m' };
    const requested = (payload.symbols ?? [])
      .map((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
      .filter(Boolean);
    const limit = (client.handshake.auth as { apiKey?: string })?.apiKey
      ? MAX_SYMBOLS_AUTHENTICATED
      : MAX_SYMBOLS_ANONYMOUS;
    if (state.symbols.size + requested.length > limit) {
      return { ok: false, error: 'SUBSCRIPTION_LIMIT', limit };
    }
    const channels = payload.channels ?? ['ticker'];
    for (const symbol of requested) {
      state.symbols.add(symbol);
      client.join(`pair:${symbol}`);
      if (channels.includes('ticker')) this.stream.subscribeTicker(symbol);
      if (channels.includes('kline')) {
        state.interval = payload.interval ?? '1m';
        this.stream.subscribeKline(symbol, state.interval);
      }
    }
    this.socketState.set(client.id, state);
    return { ok: true, subscribed: [...state.symbols], limit };
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(@ConnectedSocket() client: Socket, @MessageBody() payload: SubscribePayload) {
    const state = this.socketState.get(client.id);
    if (!state) return { ok: true, subscribed: [] };
    for (const symbol of (payload.symbols ?? []).map((s) => s.toUpperCase())) {
      if (!state.symbols.delete(symbol)) continue;
      client.leave(`pair:${symbol}`);
      this.stream.unsubscribeTicker(symbol);
      this.stream.unsubscribeKline(symbol, state.interval);
    }
    return { ok: true, subscribed: [...state.symbols] };
  }

  @SubscribeMessage('status')
  handleStatus() {
    return { provider: 'binance', ...this.stream.status };
  }

  private broadcastTicker(event: TickerStreamEvent) {
    this.server?.to(`pair:${event.exchangeSymbol}`).emit('ticker', {
      ...event,
      provider: 'binance',
      exchangeSpecific: true,
      receivedAt: new Date().toISOString(),
    });
  }

  private broadcastKline(event: KlineStreamEvent) {
    this.server?.to(`pair:${event.exchangeSymbol}`).emit('kline', {
      ...event,
      provider: 'binance',
      exchangeSpecific: true,
      receivedAt: new Date().toISOString(),
    });
  }
}
