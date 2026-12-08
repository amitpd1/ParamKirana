import { Prisma, PrismaClient } from '@prisma/client';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Executes queries inside a PostgreSQL transaction with RLS locked to a single storeId.
 * Safe across connection pools because SET LOCAL applies strictly to the transaction.
 */
export async function withStoreContext<T>(
  prisma: PrismaClient,
  storeId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(storeId)) {
    throw new Error('Invalid storeId UUID for RLS context');
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'false', true)`;
    await tx.$executeRaw`SELECT set_config('app.store_id', ${storeId}, true)`;
    return fn(tx);
  });
}

/**
 * Executes platform/system queries (slug resolution, Control Center cross-store admin)
 * with explicit audited RLS bypass inside a single transaction.
 */
export async function withSystemContext<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.store_id', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'true', true)`;
    return fn(tx);
  });
}
