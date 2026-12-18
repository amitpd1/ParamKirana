import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module';
import { AdSlotsController } from './modules/ad-slots/ad-slots.controller';
import { AdSlotService } from './modules/ad-slots/ad-slots.service';
import { AdminController } from './modules/admin/admin.controller';
import { AdminService } from './modules/admin/admin.service';
import { CartController } from './modules/cart/cart.controller';
import { CartService } from './modules/cart/cart.service';
import { CustomerAddressesController } from './modules/customer-auth/customer-addresses.controller';
import { CustomerAddressesService } from './modules/customer-auth/customer-addresses.service';
import { CustomerOrdersController } from './modules/customer-orders/customer-orders.controller';
import { CustomerOrdersService } from './modules/customer-orders/customer-orders.service';
import {
  FEATURE_FLAG_CACHE_ADAPTER,
  ValkeyFeatureFlagCacheAdapter,
} from './modules/feature-flags/feature-flag-cache.adapter';
import { FeatureFlagService } from './modules/feature-flags/feature-flag.service';
import { StorefrontController } from './modules/storefront/storefront.controller';
import { StorefrontService } from './modules/storefront/storefront.service';

describe('NestJS AppModule DI bootstrap', () => {
  const previousEnv = {
    SKIP_DB_CONNECT: process.env['SKIP_DB_CONNECT'],
    SKIP_QUEUE_CONNECT: process.env['SKIP_QUEUE_CONNECT'],
    SKIP_CACHE_CONNECT: process.env['SKIP_CACHE_CONNECT'],
    JWT_SECRET: process.env['JWT_SECRET'],
  };

  beforeAll(() => {
    process.env['SKIP_DB_CONNECT'] = 'true';
    process.env['SKIP_QUEUE_CONNECT'] = 'true';
    process.env['SKIP_CACHE_CONNECT'] = 'true';
    process.env['JWT_SECRET'] = 'bootstrap-test-jwt-secret-with-at-least-32-chars-012345';
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('boots AppModule and resolves all Developer A controllers, services, and DI providers', async () => {
    const app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });

    try {
      expect(app.get(FEATURE_FLAG_CACHE_ADAPTER)).toBeInstanceOf(ValkeyFeatureFlagCacheAdapter);
      expect(app.get(FeatureFlagService)).toBeInstanceOf(FeatureFlagService);
      expect(app.get(AdSlotService)).toBeInstanceOf(AdSlotService);
      expect(app.get(AdSlotsController)).toBeInstanceOf(AdSlotsController);
      expect(app.get(StorefrontService)).toBeInstanceOf(StorefrontService);
      expect(app.get(StorefrontController)).toBeInstanceOf(StorefrontController);
      expect(app.get(CustomerAddressesService)).toBeInstanceOf(CustomerAddressesService);
      expect(app.get(CustomerAddressesController)).toBeInstanceOf(CustomerAddressesController);
      expect(app.get(CartService)).toBeInstanceOf(CartService);
      expect(app.get(CartController)).toBeInstanceOf(CartController);
      expect(app.get(CustomerOrdersService)).toBeInstanceOf(CustomerOrdersService);
      expect(app.get(CustomerOrdersController)).toBeInstanceOf(CustomerOrdersController);
      expect(app.get(AdminService)).toBeInstanceOf(AdminService);
      expect(app.get(AdminController)).toBeInstanceOf(AdminController);
    } finally {
      await app.close();
    }
  });
});
