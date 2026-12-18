import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { CreateCustomerAddressSchema } from '@paramkirana/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { MeController } from '../../common/auth/me.controller';
import { appLogger } from '../../common/logger';
import type { PrismaService } from '../../common/prisma.service';
import { CustomerAddressesService } from './customer-addresses.service';

interface MockUserRow {
  id: string;
  phone: string;
  name: string | null;
  role: 'CUSTOMER';
  isAgeVerified18: boolean;
  createdAt: Date;
  deletedAt: Date | null;
}

interface MockAddressRow {
  id: string;
  userId: string;
  label: string;
  addressLine: string;
  landmark: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: Date;
}

function createCustomerAuthHarness() {
  const userA: MockUserRow = {
    id: randomUUID(),
    phone: '+919876543210',
    name: 'Asha Devi',
    role: 'CUSTOMER',
    isAgeVerified18: true,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    deletedAt: null,
  };
  const userB: MockUserRow = {
    id: randomUUID(),
    phone: '+919876543299',
    name: 'Karthik',
    role: 'CUSTOMER',
    isAgeVerified18: true,
    createdAt: new Date('2026-12-02T00:00:00Z'),
    deletedAt: null,
  };

  const users = new Map<string, MockUserRow>([
    [userA.id, userA],
    [userB.id, userB],
  ]);
  const addresses: MockAddressRow[] = [];
  const sessionsRevokedFor: string[] = [];

  const withSystem = vi.fn(async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const tx = {
      user: {
        findUnique: vi.fn(async (args: { where: { id: string } }) => users.get(args.where.id) ?? null),
        update: vi.fn(async (args: { where: { id: string }; data: Partial<MockUserRow> }) => {
          const existing = users.get(args.where.id)!;
          Object.assign(existing, args.data);
          return existing;
        }),
      },
      customerAddress: {
        findMany: vi.fn(async (args: { where: { userId: string } }) =>
          addresses
            .filter((a) => a.userId === args.where.userId)
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
        ),
        count: vi.fn(async (args: { where: { userId: string } }) =>
          addresses.filter((a) => a.userId === args.where.userId).length,
        ),
        updateMany: vi.fn(
          async (args: { where: { userId: string; isDefault?: boolean }; data: { isDefault: boolean } }) => {
            let count = 0;
            for (const addr of addresses) {
              if (
                addr.userId === args.where.userId &&
                (args.where.isDefault === undefined || addr.isDefault === args.where.isDefault)
              ) {
                addr.isDefault = args.data.isDefault;
                count += 1;
              }
            }
            return { count };
          },
        ),
        create: vi.fn(
          async (args: {
            data: Omit<MockAddressRow, 'id' | 'createdAt'>;
          }) => {
            const row: MockAddressRow = {
              ...args.data,
              id: randomUUID(),
              createdAt: new Date(),
            };
            addresses.push(row);
            return row;
          },
        ),
        findFirst: vi.fn(
          async (args: { where: { id?: string; userId: string } }) =>
            addresses.find(
              (a) =>
                a.userId === args.where.userId &&
                (args.where.id === undefined || a.id === args.where.id),
            ) ?? null,
        ),
        delete: vi.fn(async (args: { where: { id: string } }) => {
          const idx = addresses.findIndex((a) => a.id === args.where.id);
          if (idx >= 0) {
            addresses.splice(idx, 1);
          }
          return { id: args.where.id };
        }),
        deleteMany: vi.fn(async (args: { where: { userId: string } }) => {
          let count = 0;
          for (let i = addresses.length - 1; i >= 0; i -= 1) {
            if (addresses[i]?.userId === args.where.userId) {
              addresses.splice(i, 1);
              count += 1;
            }
          }
          return { count };
        }),
        update: vi.fn(async (args: { where: { id: string }; data: { isDefault: boolean } }) => {
          const found = addresses.find((a) => a.id === args.where.id)!;
          found.isDefault = args.data.isDefault;
          return found;
        }),
      },
      consentRecord: {
        findMany: vi.fn(async () => [
          {
            id: randomUUID(),
            purpose: 'PRIVACY_POLICY',
            version: '1.0',
            language: 'en',
            granted: true,
            recordedAt: new Date('2026-12-01T00:00:00Z'),
          },
        ]),
      },
      store: {
        findMany: vi.fn(async () => []),
      },
      order: {
        findMany: vi.fn(async () => []),
      },
      refreshSession: {
        updateMany: vi.fn(async (args: { where: { userId: string } }) => {
          sessionsRevokedFor.push(args.where.userId);
          return { count: 1 };
        }),
      },
    };
    return fn(tx);
  });

  const prisma = { withSystem } as unknown as PrismaService;
  const addressesService = new CustomerAddressesService(prisma);
  const meController = new MeController(prisma);

  const actorA: AccessTokenPayload = { sub: userA.id, role: 'CUSTOMER', deviceId: 'web-a' };
  const actorB: AccessTokenPayload = { sub: userB.id, role: 'CUSTOMER', deviceId: 'web-b' };

  return {
    userA,
    userB,
    actorA,
    actorB,
    addresses,
    sessionsRevokedFor,
    addressesService,
    meController,
  };
}

describe('CustomerAddressesService & Customer DPDP flows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates, lists, and deletes customer addresses with default switching and cross-customer isolation', async () => {
    const loggerSpy = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined as never);
    const { actorA, actorB, addressesService } = createCustomerAuthHarness();

    // First address automatically becomes default.
    const first = await addressesService.createAddress(
      actorA,
      CreateCustomerAddressSchema.parse({
        label: 'Home',
        addressLine: '42, 8th Cross, Malleshwaram',
        landmark: 'Near Sankey Tank',
        pincode: '560003',
      }),
    );
    expect(first.address.isDefault).toBe(true);

    // Second address marked default clears first address's default flag.
    const second = await addressesService.createAddress(
      actorA,
      CreateCustomerAddressSchema.parse({
        label: 'Work',
        addressLine: '19, MG Road',
        landmark: 'Opposite Metro Station',
        pincode: '560001',
        isDefault: true,
      }),
    );
    expect(second.address.isDefault).toBe(true);

    const listA = await addressesService.listAddresses(actorA);
    expect(listA.addresses).toHaveLength(2);
    expect(listA.addresses[0]?.id).toBe(second.address.id);
    expect(listA.addresses[1]?.isDefault).toBe(false);

    // Cross-customer isolation: Customer B sees 0 addresses and cannot delete Customer A's address.
    const listB = await addressesService.listAddresses(actorB);
    expect(listB.addresses).toEqual([]);
    await expect(addressesService.deleteAddress(actorB, first.address.id)).rejects.toThrow(
      NotFoundException,
    );

    // Deleting default address promotes remaining address to default.
    await addressesService.deleteAddress(actorA, second.address.id);
    const afterDelete = await addressesService.listAddresses(actorA);
    expect(afterDelete.addresses).toHaveLength(1);
    expect(afterDelete.addresses[0]?.id).toBe(first.address.id);
    expect(afterDelete.addresses[0]?.isDefault).toBe(true);

    // Zero PII (addressLine, landmark, phone) in Pino logs.
    for (const call of loggerSpy.mock.calls) {
      const payload = call[0] as Record<string, unknown>;
      expect(payload['addressLine']).toBeUndefined();
      expect(payload['landmark']).toBeUndefined();
      expect(payload['phone']).toBeUndefined();
    }
  });

  it('supports DPDP personal data export and account anonymization with address erasure', async () => {
    const { actorA, userA, addresses, sessionsRevokedFor, addressesService, meController } =
      createCustomerAuthHarness();

    await addressesService.createAddress(
      actorA,
      CreateCustomerAddressSchema.parse({
        label: 'Home',
        addressLine: '42, 8th Cross, Malleshwaram',
        landmark: 'Near Sankey Tank',
        pincode: '560003',
      }),
    );

    const exported = await meController.exportPersonalData(actorA);
    expect(exported.user.phoneMasked).toBe('98XXXX3210');
    expect(exported.addresses).toHaveLength(1);
    expect(exported.consents).toHaveLength(1);

    const deleted = await meController.deleteAccount(actorA);
    expect(deleted.deleted).toBe(true);
    expect(deleted.anonymized).toBe(true);
    expect(userA.name).toBeNull();
    expect(userA.phone).toBe(`deleted:${userA.id}`);
    expect(addresses).toHaveLength(0);
    expect(sessionsRevokedFor).toContain(userA.id);
  });
});
