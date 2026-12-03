import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter } from 'events';
import { BinanceWsEnvelope, BinanceWsKlinePayload, BinanceWsTickerPayload } from '../providers/binance/binance.types';
import { KlineStreamEvent, TickerStreamEvent } from '../providers/market-data-provider.interface';

const WS: any = (globalThis as any).WebSocket;

export interface StreamStatus {
  connected: boolean;
  streams: number;
  reconnects: number;
  lastMessageAt: string | null;
  lastError: string | null;
}

/**
 * Centralised Binance WebSocket consumer.
 *
 * Exactly one provider connection is shared by every CryptoPulse client, so the
 * platform never opens a Binance socket per website visitor. The service keeps a
 * reference-counted subscription set, reconnects with exponential backoff and
 * recovers subscriptions after a drop.
 */
@Injectable()
export class BinanceStreamService extends EventEmitter implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BinanceStreamService.name);
  private ws: any = null;
  private readonly subscriptions = new Map<string, number>();
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private watchdog: NodeJS.Timeout | null = null;
  private lastMessageAt = 0;
  private lastError: string | null = null;
  private closing = false;
  private readonly wsBase: string;
  private readonly enabled: boolean;
  private reconnects = 0;

  constructor(config: ConfigService) {
    super();
    this.wsBase = config.get<string>('binance.wsBase') ?? 'wss://data-stream.binance.vision';
    this.enabled = WS !== undefined;
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.warn('Global WebSocket unavailable in this runtime; Binance streaming disabled');
      return;
    }
    this.watchdog = setInterval(() => this.checkHealth(), 30_000);
    this.watchdog.unref?.();
  }

  async onModuleDestroy() {
    this.closing = true;
    if (this.watchdog) clearInterval(this.watchdog);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }

  get status(): StreamStatus {
    return {
      connected: this.isOpen(),
      streams: this.subscriptions.size,
      reconnects: this.reconnects,
      lastMessageAt: this.lastMessageAt ? new Date(this.lastMessageAt).toISOString() : null,
      lastError: this.lastError,
    };
  }

  private isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === 1;
  }

  /** Subscribes to a pair's ticker stream; reference counted across clients. */
  subscribeTicker(exchangeSymbol: string): void {
    this.addStream(`${exchangeSymbol.toLowerCase()}@ticker`);
  }

  subscribeKline(exchangeSymbol: string, interval = '1m'): void {
    this.addStream(`${exchangeSymbol.toLowerCase()}@kline_${interval}`);
  }

  unsubscribeTicker(exchangeSymbol: string): void {
    this.removeStream(`${exchangeSymbol.toLowerCase()}@ticker`);
  }

  unsubscribeKline(exchangeSymbol: string, interval = '1m'): void {
    this.removeStream(`${exchangeSymbol.toLowerCase()}@kline_${interval}`);
  }

  private addStream(stream: string) {
    const count = (this.subscriptions.get(stream) ?? 0) + 1;
    this.subscriptions.set(stream, count);
    if (count === 1) this.sendSubscription('SUBSCRIBE', [stream]);
    this.ensureConnected();
  }

  private removeStream(stream: string) {
    const count = (this.subscriptions.get(stream) ?? 0) - 1;
    if (count <= 0) {
      this.subscriptions.delete(stream);
      if (this.isOpen()) this.sendSubscription('UNSUBSCRIBE', [stream]);
    } else {
      this.subscriptions.set(stream, count);
    }
  }

  private ensureConnected() {
    if (!this.enabled || this.isOpen() || this.closing) return;
    if (this.reconnectTimer) return;
    this.connect();
  }

  private connect() {
    const streams = [...this.subscriptions.keys()];
    if (!streams.length) return;
    const url = `${this.wsBase}/stream?streams=${streams.join('/')}`;
    try {
      this.ws = new WS(url);
    } catch (err) {
      this.lastError = (err as Error).message;
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.lastMessageAt = Date.now();
      this.lastError = null;
      this.logger.log(`Binance stream connected (${this.subscriptions.size} streams)`);
      this.emit('status', this.status);
      // Recover any subscriptions added while disconnected.
      const missing = [...this.subscriptions.keys()];
      if (missing.length) this.sendSubscription('SUBSCRIBE', missing);
    };

    this.ws.onmessage = (event: { data: string }) => {
      this.lastMessageAt = Date.now();
      try {
        const envelope = JSON.parse(event.data) as BinanceWsEnvelope<unknown>;
        this.handleEnvelope(envelope);
      } catch (err) {
        this.logger.debug(`Malformed stream frame: ${(err as Error).message}`);
      }
    };

    this.ws.onerror = (event: { message?: string }) => {
      this.lastError = event?.message ?? 'websocket error';
      this.logger.warn(`Binance stream error: ${this.lastError}`);
    };

    this.ws.onclose = () => {
      this.emit('status', this.status);
      if (!this.closing) {
        this.logger.warn('Binance stream closed; scheduling reconnect');
        this.scheduleReconnect();
      }
    };
  }

  private scheduleReconnect() {
    if (this.closing || this.reconnectTimer) return;
    this.reconnectAttempts++;
    this.reconnects++;
    const delay = Math.min(30_000, 500 * 2 ** Math.min(this.reconnectAttempts, 6)) + Math.random() * 400;
    this.logger.log(`Reconnecting to Binance in ${Math.round(delay)}ms (attempt ${this.reconnectAttempts})`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ws = null;
      if (this.subscriptions.size) this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private checkHealth() {
    if (!this.subscriptions.size) return;
    if (!this.isOpen()) {
      this.ensureConnected();
      return;
    }
    // Binance sends a ping every 3 minutes; silence beyond 4 minutes means a dead link.
    if (this.lastMessageAt && Date.now() - this.lastMessageAt > 4 * 60 * 1000) {
      this.logger.warn('Stale Binance stream detected, forcing reconnect');
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
  }

  private sendSubscription(method: 'SUBSCRIBE' | 'UNSUBSCRIBE', params: string[]) {
    if (!this.isOpen()) return;
    try {
      this.ws.send(JSON.stringify({ method, params, id: Date.now() }));
    } catch (err) {
      this.logger.debug(`Failed to ${method}: ${(err as Error).message}`);
    }
  }

  private handleEnvelope(envelope: BinanceWsEnvelope<unknown>) {
    const data = envelope.data as { e?: string };
    if (data?.e === '24hrTicker') {
      const t = data as BinanceWsTickerPayload;
      const event: TickerStreamEvent = {
        exchangeSymbol: t.s,
        lastPrice: t.c,
        priceChangePct: t.P ?? null,
        highPrice: t.h ?? null,
        lowPrice: t.l ?? null,
        volumeBase: t.v ?? null,
        volumeQuote: t.q ?? null,
        eventTime: new Date(t.E),
      };
      this.emit('ticker', event);
    } else if (data?.e === 'kline') {
      const k = data as BinanceWsKlinePayload;
      const event: KlineStreamEvent = {
        exchangeSymbol: k.s,
        interval: k.k.i as KlineStreamEvent['interval'],
        candle: {
          openTime: new Date(k.k.t),
          closeTime: new Date(k.k.T),
          open: k.k.o,
          high: k.k.h,
          low: k.k.l,
          close: k.k.c,
          volumeBase: k.k.v,
          volumeQuote: k.k.q,
          tradeCount: k.k.n ?? null,
        },
        isClosed: k.k.x,
      };
      this.emit('kline', event);
    }
  }
}
