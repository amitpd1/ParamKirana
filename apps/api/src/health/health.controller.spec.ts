import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../common/prisma.service';
import type { FeatureFlagCacheAdapter } from '../modules/feature-flags/feature-flag-cache.adapter';
import { HealthController } from './health.controller';

function makePrisma(healthy: boolean): PrismaService {
  return {
    client: {
      $queryRaw: healthy
        ? vi.fn().mockResolvedValue([{ '?column?': 1 }])
        : vi.fn().mockRejectedValue(new Error('DB connection refused')),
    },
  } as unknown as PrismaService;
}

function makeCache(state: 'up' | 'down' | 'skipped'): FeatureFlagCacheAdapter {
  return {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    getVersion: vi.fn(),
    bumpVersion: vi.fn(),
    ping: vi.fn().mockResolvedValue(state),
    close: vi.fn(),
  };
}

describe('HealthController', () => {
  it('returns status=ok when Postgres and Valkey are up', async () => {
    const controller = new HealthController(makePrisma(true), makeCache('up'));
    const result = await controller.check();
    expect(result.status).toBe('ok');
    expect(result.db).toBe('up');
    expect(result.valkey).toBe('up');
  });

  it('returns status=ok when Postgres is up and Valkey is skipped (test/no-cache mode)', async () => {
    const controller = new HealthController(makePrisma(true), makeCache('skipped'));
    const result = await controller.check();
    expect(result.status).toBe('ok');
    expect(result.db).toBe('up');
    expect(result.valkey).toBe('skipped');
  });

  it('returns status=degraded and sets HTTP 503 when Valkey is down', async () => {
    const controller = new HealthController(makePrisma(true), makeCache('down'));
    const statusSpy = vi.fn();
    const result = await controller.check({ status: statusSpy } as never);
    expect(result.status).toBe('degraded');
    expect(result.db).toBe('up');
    expect(result.valkey).toBe('down');
    expect(statusSpy).toHaveBeenCalledWith(503);
  });

  it('returns status=degraded and sets HTTP 503 when Postgres is down', async () => {
    const controller = new HealthController(makePrisma(false), makeCache('up'));
    const statusSpy = vi.fn();
    const result = await controller.check({ status: statusSpy } as never);
    expect(result.status).toBe('degraded');
    expect(result.db).toBe('down');
    expect(result.valkey).toBe('up');
    expect(statusSpy).toHaveBeenCalledWith(503);
  });
});
