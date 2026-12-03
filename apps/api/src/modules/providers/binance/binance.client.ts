import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { request } from 'undici';

export class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly endpoint: string,
    readonly retryable: boolean,
    readonly body?: string,
  ) {
    super(message);
    this.name = 'ProviderRequestError';
  }
}

export interface BinanceRequestOptions {
  params?: Record<string, string | number | undefined>;
  timeoutMs?: number;
}

/**
 * Low-level Binance Spot public REST client.
 *
 * Responsibilities: timeouts, exponential backoff with jitter, retry policy,
 * rate-limit awareness (429/418 + X-MBX-USED-WEIGHT-1M), geo-block detection (451)
 * and endpoint fallback. No business logic lives here.
 */
@Injectable()
export class BinanceClient {
  private readonly logger = new Logger(BinanceClient.name);
  private readonly restBase: string;
  private readonly fallbacks: string[];
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly rateLimitPerMinute: number;
  private weightUsed1m = 0;
  private weightWindowStart = 0;

  constructor(config: ConfigService) {
    this.restBase = config.get<string>('binance.restBase')!;
    this.fallbacks = config.get<string[]>('binance.restFallbacks') ?? [];
    this.timeoutMs = config.get<number>('binance.timeoutMs') ?? 10000;
    this.maxRetries = config.get<number>('binance.maxRetries') ?? 3;
    this.rateLimitPerMinute = config.get<number>('binance.rateLimitPerMinute') ?? 1200;
  }

  get baseUrl() {
    return this.restBase;
  }

  get currentWeight(): number {
    if (Date.now() - this.weightWindowStart > 60_000) return 0;
    return this.weightUsed1m;
  }

  /** True when local accounting says we are close to the provider weight ceiling. */
  isNearRateLimit(): boolean {
    return this.currentWeight > this.rateLimitPerMinute * 0.9;
  }

  async get<T>(path: string, options: BinanceRequestOptions = {}): Promise<T> {
    const bases = [this.restBase, ...this.fallbacks];
    let lastError: ProviderRequestError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      for (const base of bases) {
        try {
          return await this.execute<T>(base, path, options);
        } catch (err) {
          const e = err as ProviderRequestError;
          lastError = e;
          if (e.status === 451) {
            // Geo-restricted endpoint: try next base without consuming a retry.
            this.logger.warn(`Binance endpoint ${base} is geo-restricted (451); trying fallback`);
            continue;
          }
          if (!e.retryable) throw e;
        }
      }
      if (attempt < this.maxRetries) {
        const backoff = Math.min(8000, 250 * 2 ** attempt) + Math.floor(Math.random() * 250);
        this.logger.warn(`Binance ${path} failed (${lastError?.message}); retry ${attempt + 1} in ${backoff}ms`);
        await new Promise((r) => setTimeout(r, backoff));
      }
    }
    throw lastError ?? new ProviderRequestError('Binance request failed', 0, path, false);
  }

  private async execute<T>(base: string, path: string, options: BinanceRequestOptions): Promise<T> {
    const url = new URL(path, base);
    Object.entries(options.params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? this.timeoutMs);
    try {
      const res = await request(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'User-Agent': 'CryptoPulse/1.0 (+market-data)' },
      });
      const text = await res.body.text();
      this.trackWeight(res.headers);

      if (res.statusCode === 429 || res.statusCode === 418) {
        const retryAfter = Number(res.headers['retry-after'] ?? 5);
        this.logger.warn(`Binance rate limit hit (${res.statusCode}); backing off ${retryAfter}s`);
        await new Promise((r) => setTimeout(r, Math.min(retryAfter, 30) * 1000));
        throw new ProviderRequestError('Rate limited by Binance', res.statusCode, path, true, text);
      }
      if (res.statusCode === 451) {
        throw new ProviderRequestError('Binance endpoint geo-restricted (HTTP 451)', 451, path, false, text);
      }
      if (res.statusCode >= 500) {
        throw new ProviderRequestError(`Binance server error ${res.statusCode}`, res.statusCode, path, true, text);
      }
      if (res.statusCode >= 400) {
        throw new ProviderRequestError(`Binance rejected request ${res.statusCode}`, res.statusCode, path, false, text);
      }
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new ProviderRequestError('Malformed JSON from Binance', 502, path, true, text.slice(0, 200));
      }
    } catch (err) {
      if (err instanceof ProviderRequestError) throw err;
      const e = err as Error;
      if (e.name === 'AbortError') {
        throw new ProviderRequestError(`Binance timeout after ${options.timeoutMs ?? this.timeoutMs}ms`, 504, path, true);
      }
      throw new ProviderRequestError(`Binance network error: ${e.message}`, 503, path, true);
    } finally {
      clearTimeout(timer);
    }
  }

  private trackWeight(headers: Record<string, string | string[] | undefined>) {
    const raw = headers['x-mbx-used-weight-1m'];
    if (typeof raw === 'string') {
      const value = Number(raw);
      if (Number.isFinite(value)) {
        if (Date.now() - this.weightWindowStart > 60_000) {
          this.weightWindowStart = Date.now();
        }
        this.weightUsed1m = value;
      }
    }
  }
}
