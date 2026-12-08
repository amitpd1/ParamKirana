import { PrismaClient } from '@prisma/client';

let singletonClient: PrismaClient | undefined;

export function createPrismaClient(datasourceUrl?: string): PrismaClient {
  return new PrismaClient({
    ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
  });
}

export function getPrismaClient(): PrismaClient {
  if (!singletonClient) {
    singletonClient = createPrismaClient();
  }
  return singletonClient;
}
