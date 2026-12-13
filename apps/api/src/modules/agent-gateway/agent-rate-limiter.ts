import { HttpException, HttpStatus, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { AGENT_POLICY_BOUNDS } from '@paramkirana/shared';
import Redis from 'ioredis';
import { appLogger } from '../../common/logger';

export const AGENT_RATE_LIMITER = Symbol('AGENT_RATE_LIMITER');
export const AGENT_RATE_WINDOW_MS = 5 * 60 * 1000;

export interface AgentRateLimiter {
  consume(storeId: string, nowMs?: number): Promise<{ remaining: number; limit: number }>;
  close(): Promise<void>;
}

/**
 * Per-store Valkey rate limiter (30 agent mutations / 5 min per store, Spec 04 Section 5).
 * Falls back cleanly to an in-memory sliding window in unit/test mode when Valkey is disabled.
 */
@Injectable()
export class ValkeyAgentRateLimiter implements AgentRateLimiter, OnModuleDestroy {
  private readonly redis: Redis | null;
  private readonly memoryBuckets = new Map<string, number[]>();
  private readonly limit = AGENT_POLICY_BOUNDS.maxMutationsPerFiveMin;

  constructor() {
    const disabled =
      process.env['SKIP_QUEUE_CONNECT'] === 'true' || process.env['NODE_ENV'] === 'test';
    if (disabled) {
      this.redis = null;
      return;
    }

    const valkeyUrl = process.env['VALKEY_URL'] ?? 'redis://localhost:6379';
    this.redis = new Redis(valkeyUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', (err) => {
      appLogger.warn({ err: err.message }, 'Valkey agent rate limiter connection warning');
    });
  }

  async consume(storeId: string, nowMs = Date.now()): Promise<{ remaining: number; limit: number }> {
    if (this.redis) {
      try {
        return await this.consumeInValkey(storeId);
      } catch (err) {
        if (err instanceof HttpException) {
          throw err;
        }
        appLogger.warn(
          { storeId, err: err instanceof Error ? err.message : 'Valkey error' },
          'Valkey rate limiter unavailable; falling back to in-memory window',
        );
      }
    }
    return this.consumeInMemory(storeId, nowMs);
  }

  private async consumeInValkey(storeId: string): Promise<{ remaining: number; limit: number }> {
    const client = this.redis!;
    const windowBucket = Math.floor(Date.now() / AGENT_RATE_WINDOW_MS);
    const key = `pk:agent:rl:${storeId}:${windowBucket}`;
    const ttlSeconds = Math.ceil(AGENT_RATE_WINDOW_MS / 1000);

    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, ttlSeconds);
    }

    if (count > this.limit) {
      throw new HttpException(
        {
          code: 'AGENT_RATE_LIMITED',
          limit: this.limit,
          windowSeconds: ttlSeconds,
          message: `Agent mutation rate limit exceeded (max ${this.limit} per 5 minutes).`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return {
      remaining: Math.max(0, this.limit - count),
      limit: this.limit,
    };
  }

  private consumeInMemory(storeId: string, nowMs: number): { remaining: number; limit: number } {
    const cutoff = nowMs - AGENT_RATE_WINDOW_MS;
    const recent = (this.memoryBuckets.get(storeId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.limit) {
      this.memoryBuckets.set(storeId, recent);
      throw new HttpException(
        {
          code: 'AGENT_RATE_LIMITED',
          limit: this.limit,
          windowSeconds: Math.ceil(AGENT_RATE_WINDOW_MS / 1000),
          message: `Agent mutation rate limit exceeded (max ${this.limit} per 5 minutes).`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(nowMs);
    this.memoryBuckets.set(storeId, recent);
    return {
      remaining: Math.max(0, this.limit - recent.length),
      limit: this.limit,
    };
  }

  async close(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => {
        this.redis?.disconnect();
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }
}
