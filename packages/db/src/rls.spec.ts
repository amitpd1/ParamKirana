import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client.js';
import { withStoreContext, withSystemContext } from './rls.helper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const hasLiveDb = Boolean(process.env['DATABASE_URL']);
if (process.env['CI'] === 'true' && !hasLiveDb) {
  throw new Error(
    'DATABASE_URL must be set in CI so PostgreSQL RLS isolation tests cannot be silently skipped.',
  );
}

describe.skipIf(!hasLiveDb)('PostgreSQL Row-Level Security (Cross-Store Isolation)', () => {
  const appPrisma = createPrismaClient(process.env['DATABASE_URL']);

  afterAll(async () => {
    await appPrisma.$disconnect();
  });

  it('connects using a restricted non-superuser, NOBYPASSRLS role', async () => {
    const rows = await appPrisma.$queryRaw<
      Array<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>
    >`SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;

    expect(rows.length).toBe(1);
    const role = rows[0];
    expect(role?.rolsuper).toBe(false);
    expect(role?.rolbypassrls).toBe(false);
  });

  it('returns 0 store_products when no store context is set', async () => {
    const count = await appPrisma.storeProduct.count();
    expect(count).toBe(0);
  });

  it('strictly isolates Store A from Store B on read and write', async () => {
    const stores = await withSystemContext(appPrisma, (tx) =>
      tx.store.findMany({
        where: { slug: { in: ['ravi-stores', 'sri-lakshmi-stores'] } },
      }),
    );

    const storeA = stores.find((s) => s.slug === 'ravi-stores');
    const storeB = stores.find((s) => s.slug === 'sri-lakshmi-stores');
    expect(storeA).toBeDefined();
    expect(storeB).toBeDefined();
    if (!storeA || !storeB) return;

    const storeAItems = await withStoreContext(appPrisma, storeA.id, (tx) =>
      tx.storeProduct.findMany({ take: 5 }),
    );
    expect(storeAItems.length).toBeGreaterThan(0);
    expect(storeAItems.every((item) => item.storeId === storeA.id)).toBe(true);

    const storeBItem = await withStoreContext(appPrisma, storeB.id, (tx) =>
      tx.storeProduct.findFirst(),
    );
    expect(storeBItem).not.toBeNull();
    if (!storeBItem) return;

    // Attempting to read Store B's product while scoped to Store A must return null
    const leaked = await withStoreContext(appPrisma, storeA.id, (tx) =>
      tx.storeProduct.findUnique({ where: { id: storeBItem.id } }),
    );
    expect(leaked).toBeNull();

    // Attempting to update Store B's product while scoped to Store A must update 0 rows
    const updated = await withStoreContext(appPrisma, storeA.id, (tx) =>
      tx.storeProduct.updateMany({
        where: { id: storeBItem.id },
        data: { pricePaise: 100 },
      }),
    );
    expect(updated.count).toBe(0);
  });
});

describe('RLS helper input validation & SQL splitting', () => {
  it('rejects non-UUID storeId before opening a transaction', async () => {
    const dummy = createPrismaClient('postgresql://user:pass@localhost:5432/db');
    await expect(
      withStoreContext(dummy, 'not-a-uuid', async () => 'unreachable'),
    ).rejects.toThrow('Invalid storeId UUID');
  });

  it('splits rls_and_indexes.sql into single executable PostgreSQL statements', () => {
    const sql = readFileSync(resolve(__dirname, '../prisma/sql/rls_and_indexes.sql'), 'utf-8');
    const statements = sql
      .split(/^-- @statement\s*$/m)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    expect(statements.length).toBe(12);
    expect(statements[0]).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(statements.some((s) => s.startsWith('DO $$'))).toBe(true);
    expect(statements.some((s) => s.includes("'ad_events'"))).toBe(true);
    expect(statements[statements.length - 1]).toContain('CREATE POLICY tenant_isolation_policy ON audit_logs');
  });

  it('ships RLS policies and trigram indexes inside versioned Prisma migrations', () => {
    const migrationSql = readFileSync(
      resolve(__dirname, '../prisma/migrations/20261216000000_init_schema_and_rls/migration.sql'),
      'utf-8',
    );
    expect(migrationSql).toContain('CREATE TABLE "users"');
    expect(migrationSql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(migrationSql).toContain("'ad_events'");
    expect(migrationSql).toContain('FORCE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('CREATE POLICY tenant_isolation_policy ON audit_logs');
  });

  it('passes DATABASE_URL and CI through turbo.json test env so CI runs live RLS suites', () => {
    const turboConfig = JSON.parse(
      readFileSync(resolve(__dirname, '../../../turbo.json'), 'utf-8'),
    ) as {
      globalEnv?: string[];
      globalPassThroughEnv?: string[];
      tasks?: { test?: { env?: string[]; passThroughEnv?: string[] } };
    };
    const testEnv = new Set<string>([
      ...(turboConfig.globalEnv ?? []),
      ...(turboConfig.globalPassThroughEnv ?? []),
      ...(turboConfig.tasks?.test?.env ?? []),
      ...(turboConfig.tasks?.test?.passThroughEnv ?? []),
    ]);
    expect(testEnv.has('DATABASE_URL')).toBe(true);
    expect(testEnv.has('CI')).toBe(true);
  });
});
