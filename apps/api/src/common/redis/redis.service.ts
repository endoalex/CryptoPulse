import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis wrapper with an in-process fallback so that a Redis outage degrades
 * caching/rate-limiting instead of taking the API down. Every fallback path is
 * logged once per key-space to avoid log storms.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private subscriber: Redis | null = null;
  private available = false;
  private warned = false;
  private readonly memory = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    if (!this.config.get<boolean>('redis.enabled')) {
      this.logger.warn('Redis disabled by configuration; using in-process fallback.');
      return;
    }
    const url = this.config.get<string>('redis.url')!;
    this.client = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    this.client.on('error', (err) => this.handleError(err));
    this.client.on('ready', () => {
      this.available = true;
      this.warned = false;
      this.logger.log('Redis connected');
    });
    this.client.connect().catch((err) => this.handleError(err));
  }

  async onModuleDestroy() {
    await this.client?.quit().catch(() => undefined);
    await this.subscriber?.quit().catch(() => undefined);
  }

  private handleError(err: Error) {
    this.available = false;
    if (!this.warned) {
      this.logger.warn(`Redis unavailable, using fallback: ${err.message}`);
      this.warned = true;
    }
  }

  get isAvailable() {
    return this.available;
  }

  async get(key: string): Promise<string | null> {
    if (this.available && this.client) {
      try {
        return await this.client.get(key);
      } catch (err) {
        this.handleError(err as Error);
      }
    }
    const hit = this.memory.get(key);
    if (!hit) return null;
    if (hit.expiresAt && hit.expiresAt < Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return hit.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.available && this.client) {
      try {
        if (ttlSeconds) await this.client.set(key, value, 'EX', ttlSeconds);
        else await this.client.set(key, value);
        return;
      } catch (err) {
        this.handleError(err as Error);
      }
    }
    this.memory.set(key, { value, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0 });
  }

  async del(...keys: string[]): Promise<void> {
    if (this.available && this.client && keys.length) {
      try {
        await this.client.del(...keys);
      } catch (err) {
        this.handleError(err as Error);
      }
    }
    keys.forEach((k) => this.memory.delete(k));
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  /** Atomic counter used by rate limiting and quota accounting. */
  async incrWithTtl(key: string, ttlSeconds: number): Promise<{ count: number; ttl: number; atomic: boolean }> {
    if (this.available && this.client) {
      try {
        const results = await this.client.multi().incr(key).ttl(key).exec();
        let count = Number(results?.[0]?.[1] ?? 1);
        let ttl = Number(results?.[1]?.[1] ?? -1);
        if (ttl < 0) {
          await this.client.expire(key, ttlSeconds);
          ttl = ttlSeconds;
        }
        return { count, ttl, atomic: true };
      } catch (err) {
        this.handleError(err as Error);
      }
    }
    const now = Date.now();
    const hit = this.memory.get(key);
    if (!hit || (hit.expiresAt && hit.expiresAt < now)) {
      this.memory.set(key, { value: '1', expiresAt: now + ttlSeconds * 1000 });
      return { count: 1, ttl: ttlSeconds, atomic: false };
    }
    const count = Number(hit.value) + 1;
    hit.value = String(count);
    return { count, ttl: Math.max(1, Math.ceil((hit.expiresAt - now) / 1000)), atomic: false };
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number }> {
    const start = Date.now();
    if (!this.client) return { ok: false, latencyMs: 0 };
    try {
      await this.client.ping();
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
  }

  getClient(): Redis | null {
    return this.client;
  }
}
