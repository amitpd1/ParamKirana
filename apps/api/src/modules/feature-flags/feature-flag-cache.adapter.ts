import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { appLogger } from '../../common/logger';

export const FEATURE_FLAG_CACHE_ADAPTER = Symbol('FEATURE_FLAG_CACHE_ADAPTER');
export const FEATURE_FLAG_CACHE_TTL_SECONDS = 30;
const VERSION_CACHE_KEY = 'ff:version';

export interface FeatureFlagCacheAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  getVersion(): Promise<string>;
  bumpVersion(): Promise<string>;
  ping?(): Promise<'up' | 'down' | 'skipped'>;
  close(): Promise<void>;
}

export interface ValkeyClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', time: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  ping?(): Promise<string>;
  quit(): Promise<unknown>;
  disconnect(): void;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

interface CacheEntry {
  value: string;
  expiresAtMs: number;
}

export class InMemoryFeatureFlagCacheAdapter implements FeatureFlagCacheAdapter {
  private readonly entries = new Map<string, CacheEntry>();
  private version = 0;

  constructor(private readonly nowMs: () => number = () => Date.now()) {}

  async get(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }
    if (this.nowMs() >= entry.expiresAtMs) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (ttlSeconds <= 0) {
      this.entries.delete(key);
      return;
    }
    this.entries.set(key, {
      value,
      expiresAtMs: this.nowMs() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async getVersion(): Promise<string> {
    return String(this.version);
  }

  async bumpVersion(): Promise<string> {
    this.version += 1;
    return String(this.version);
  }

  async ping(): Promise<'up' | 'down' | 'skipped'> {
    return 'skipped';
  }

  async close(): Promise<void> {
    this.entries.clear();
  }
}

@Injectable()
export class ValkeyFeatureFlagCacheAdapter implements FeatureFlagCacheAdapter, OnModuleDestroy {
  private redis: ValkeyClientLike | null;
  private fallback: InMemoryFeatureFlagCacheAdapter | null;

  constructor() {
    const useInMemory =
      process.env['SKIP_CACHE_CONNECT'] === 'true' || process.env['NODE_ENV'] === 'test';

    if (useInMemory) {
      this.redis = null;
      this.fallback = new InMemoryFeatureFlagCacheAdapter();
      return;
    }

    const valkeyUrl = process.env['VALKEY_URL'] ?? 'redis://localhost:6379';
    const client = new Redis(valkeyUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
    });

    client.on('error', (error: Error) => {
      appLogger.warn({ err: error.message }, 'Valkey feature-flag cache error');
    });

    this.redis = client;
    this.fallback = null;
  }

  /**
   * Factory helper for unit tests injecting a deterministic Valkey/Redis client stub
   * without adding constructor parameters to the NestJS @Injectable() class.
   */
  static withClient(injectedClient: ValkeyClientLike): ValkeyFeatureFlagCacheAdapter {
    const adapter = Object.create(
      ValkeyFeatureFlagCacheAdapter.prototype,
    ) as ValkeyFeatureFlagCacheAdapter;
    adapter.redis = injectedClient;
    adapter.fallback = null;
    return adapter;
  }

  async get(key: string): Promise<string | null> {
    if (this.fallback) {
      return this.fallback.get(key);
    }
    if (!this.redis) {
      return null;
    }

    try {
      return await this.redis.get(key);
    } catch (error) {
      appLogger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', key },
        'Valkey feature-flag cache get failed; falling back to PostgreSQL',
      );
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.fallback) {
      await this.fallback.set(key, value, ttlSeconds);
      return;
    }
    if (!this.redis || ttlSeconds <= 0) {
      return;
    }

    try {
      await this.redis.set(key, value, 'EX', ttlSeconds);
    } catch (error) {
      appLogger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', key },
        'Valkey feature-flag cache set failed',
      );
    }
  }

  async del(key: string): Promise<void> {
    if (this.fallback) {
      await this.fallback.del(key);
      return;
    }
    if (!this.redis) {
      return;
    }

    try {
      await this.redis.del(key);
    } catch (error) {
      appLogger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', key },
        'Valkey feature-flag cache delete failed',
      );
    }
  }

  async getVersion(): Promise<string> {
    if (this.fallback) {
      return this.fallback.getVersion();
    }
    if (!this.redis) {
      return '0';
    }

    try {
      const version = await this.redis.get(VERSION_CACHE_KEY);
      return version ?? '0';
    } catch (error) {
      appLogger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error' },
        'Valkey feature-flag cache version read failed; falling back to version 0',
      );
      return '0';
    }
  }

  async bumpVersion(): Promise<string> {
    if (this.fallback) {
      return this.fallback.bumpVersion();
    }
    if (!this.redis) {
      return '0';
    }

    try {
      const next = await this.redis.incr(VERSION_CACHE_KEY);
      return String(next);
    } catch (error) {
      appLogger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error' },
        'Valkey feature-flag cache version bump failed',
      );
      return '0';
    }
  }

  async ping(): Promise<'up' | 'down' | 'skipped'> {
    if (this.fallback || !this.redis) {
      return 'skipped';
    }
    if (typeof this.redis.ping !== 'function') {
      return 'skipped';
    }

    try {
      const pong = await this.redis.ping();
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async close(): Promise<void> {
    if (this.fallback) {
      await this.fallback.close();
      return;
    }
    if (!this.redis) {
      return;
    }

    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }
}
