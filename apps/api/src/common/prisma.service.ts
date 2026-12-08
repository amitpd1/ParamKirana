import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  Prisma,
  PrismaClient,
  createPrismaClient,
  withStoreContext,
  withSystemContext,
} from '@paramkirana/db';
import { appLogger } from './logger';

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  public readonly client: PrismaClient;

  constructor() {
    this.client = createPrismaClient(process.env['DATABASE_URL']);
  }

  async onModuleInit(): Promise<void> {
    if (process.env['SKIP_DB_CONNECT'] === 'true') {
      return;
    }
    await this.client.$connect();
    appLogger.info('PostgreSQL connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }

  async withStore<T>(
    storeId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return withStoreContext(this.client, storeId, fn);
  }

  async withSystem<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return withSystemContext(this.client, fn);
  }
}
