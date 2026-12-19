import { Controller, Get, HttpStatus, Inject, Optional, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../common/prisma.service';
import {
  FEATURE_FLAG_CACHE_ADAPTER,
  type FeatureFlagCacheAdapter,
} from '../modules/feature-flags/feature-flag-cache.adapter';

const HEALTH_PROBE_TIMEOUT_MS = 2_500;

async function withProbeTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Health probe timed out')), timeoutMs);
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(FEATURE_FLAG_CACHE_ADAPTER)
    private readonly cacheAdapter?: FeatureFlagCacheAdapter,
  ) {}

  @Get()
  async check(@Res({ passthrough: true }) res?: Response) {
    let db: 'up' | 'down' = 'down';
    try {
      await withProbeTimeout(this.prisma.client.$queryRaw`SELECT 1`, HEALTH_PROBE_TIMEOUT_MS);
      db = 'up';
    } catch {
      db = 'down';
    }

    let valkey: 'up' | 'down' | 'skipped' = 'skipped';
    if (this.cacheAdapter?.ping) {
      try {
        valkey = await withProbeTimeout(this.cacheAdapter.ping(), HEALTH_PROBE_TIMEOUT_MS);
      } catch {
        valkey = 'down';
      }
    }

    const healthy = db === 'up' && valkey !== 'down';
    if (!healthy && res) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      status: healthy ? 'ok' : 'degraded',
      service: 'paramkirana-api',
      db,
      valkey,
      timestampUtc: new Date().toISOString(),
    };
  }
}
