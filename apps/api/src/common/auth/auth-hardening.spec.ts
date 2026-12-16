import { randomUUID } from 'node:crypto';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { SmsProvider } from '../../adapters/interfaces';
import type { PrismaService } from '../prisma.service';
import { AuthController } from './auth.controller';
import { JwtTokenService } from './jwt.service';
import { MeController } from './me.controller';
import { OTP_MAX_ATTEMPTS, OtpSecurityService } from './otp.service';

const TEST_JWT_SECRET = 'test-auth-hardening-secret-key-at-least-32-chars';

describe('BE-C1 & BE-C2 AuthController OTP and refresh token hardening', () => {
  it('invalidates prior OTPs on request, enforces purpose binding, caps attempts atomically, and blocks single-OTP replay', async () => {
    const otpSecurity = new OtpSecurityService();
    const jwtService = new JwtTokenService(TEST_JWT_SECRET);
    const sentCodes: string[] = [];
    const smsProvider: SmsProvider = {
      sendOtp: vi.fn().mockImplementation(async (_phone: string, code: string) => {
        sentCodes.push(code);
        return { delivered: true, providerMessageId: 'sms-1' };
      }),
    };

    interface ChallengeRow {
      id: string;
      phone: string;
      codeHash: string;
      purpose: 'LOGIN' | 'CHECKOUT';
      attempts: number;
      expiresAt: Date;
      consumedAt: Date | null;
      createdAt: Date;
    }

    const challenges: ChallengeRow[] = [];
    const userId = randomUUID();
    const sessions: Array<Record<string, unknown>> = [];

    const tx = {
      otpChallenge: {
        updateMany: vi.fn().mockImplementation(
          async ({
            where,
            data,
          }: {
            where: {
              id?: string;
              phone?: string;
              purpose?: string;
              consumedAt?: null;
              attempts?: { lt: number };
              expiresAt?: { gt: Date };
            };
            data: { consumedAt?: Date; attempts?: { increment: number } };
          }) => {
            let count = 0;
            for (const row of challenges) {
              if (where.id && row.id !== where.id) continue;
              if (where.phone && row.phone !== where.phone) continue;
              if (where.purpose && row.purpose !== where.purpose) continue;
              if (where.consumedAt === null && row.consumedAt !== null) continue;
              if (where.attempts?.lt !== undefined && !(row.attempts < where.attempts.lt)) continue;
              if (where.expiresAt?.gt && !(row.expiresAt > where.expiresAt.gt)) continue;
              if (data.consumedAt) row.consumedAt = data.consumedAt;
              if (data.attempts?.increment) row.attempts += data.attempts.increment;
              count += 1;
            }
            return { count };
          },
        ),
        create: vi.fn().mockImplementation(async ({ data }: { data: Omit<ChallengeRow, 'id' | 'attempts' | 'consumedAt' | 'createdAt'> }) => {
          const row: ChallengeRow = {
            id: randomUUID(),
            phone: data.phone,
            codeHash: data.codeHash,
            purpose: data.purpose,
            attempts: 0,
            expiresAt: data.expiresAt,
            consumedAt: null,
            createdAt: new Date(Date.now() + challenges.length * 10),
          };
          challenges.push(row);
          return row;
        }),
        findFirst: vi.fn().mockImplementation(
          async ({
            where,
          }: {
            where: { phone: string; purpose: string; consumedAt: null; expiresAt: { gt: Date } };
          }) => {
            const matches = challenges
              .filter(
                (r) =>
                  r.phone === where.phone &&
                  r.purpose === where.purpose &&
                  r.consumedAt === null &&
                  r.expiresAt > where.expiresAt.gt,
              )
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            return matches[0] ?? null;
          },
        ),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({
          id: userId,
          phone: '+919876543210',
          name: 'Ravi',
          role: 'OWNER',
          deletedAt: null,
        }),
      },
      consentRecord: { create: vi.fn().mockResolvedValue({ id: randomUUID() }) },
      refreshSession: {
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
          sessions.push(data);
          return { id: randomUUID(), ...data };
        }),
      },
      store: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    const prisma = {
      withSystem: async <T>(fn: (client: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const controller = new AuthController(prisma, otpSecurity, jwtService, smsProvider);
    const req = { ip: '127.0.0.1' } as Request;

    // Issue two LOGIN OTPs: second invalidates the first
    await controller.requestOtp({ phone: '+919876543210', purpose: 'LOGIN' }, req);
    await controller.requestOtp({ phone: '+919876543210', purpose: 'LOGIN' }, req);
    expect(challenges).toHaveLength(2);
    expect(challenges[0]?.consumedAt).not.toBeNull();
    expect(challenges[1]?.consumedAt).toBeNull();

    const validCode = sentCodes[1]!;

    // Purpose mismatch: CHECKOUT cannot verify a LOGIN OTP
    await expect(
      controller.verifyOtp(
        {
          phone: '+919876543210',
          code: validCode,
          purpose: 'CHECKOUT',
          deviceId: 'dev-1',
          platform: 'ANDROID',
          consentVersion: '1.0',
          language: 'en',
          isAge18Plus: true,
        },
        req,
      ),
    ).rejects.toThrow(UnauthorizedException);

    // Wrong code increments attempts up to OTP_MAX_ATTEMPTS - 1
    const wrongCode = validCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < OTP_MAX_ATTEMPTS - 1; i += 1) {
      await expect(
        controller.verifyOtp(
          {
            phone: '+919876543210',
            code: wrongCode,
            purpose: 'LOGIN',
            deviceId: 'dev-1',
            platform: 'ANDROID',
            consentVersion: '1.0',
            language: 'en',
            isAge18Plus: true,
          },
          req,
        ),
      ).rejects.toThrow('Invalid OTP code');
    }
    expect(challenges[1]?.attempts).toBe(OTP_MAX_ATTEMPTS - 1);

    // Valid code succeeds once
    const verified = await controller.verifyOtp(
      {
        phone: '+919876543210',
        code: validCode,
        purpose: 'LOGIN',
        deviceId: 'dev-1',
        platform: 'ANDROID',
        consentVersion: '1.0',
        language: 'en',
        isAge18Plus: true,
      },
      req,
    );
    expect(verified.accessToken).toBeTruthy();
    expect(sessions).toHaveLength(1);

    // Replaying the same OTP fails immediately
    await expect(
      controller.verifyOtp(
        {
          phone: '+919876543210',
          code: validCode,
          purpose: 'LOGIN',
          deviceId: 'dev-2',
          platform: 'ANDROID',
          consentVersion: '1.0',
          language: 'en',
          isAge18Plus: true,
        },
        req,
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rate-limits otp/verify attempts per phone and per IP', () => {
    const otpSecurity = new OtpSecurityService();
    const now = Date.now();
    for (let i = 0; i < 10; i += 1) {
      otpSecurity.assertVerifyRateLimit('+919876543210', '10.0.0.1', now);
    }
    expect(() => otpSecurity.assertVerifyRateLimit('+919876543210', '10.0.0.1', now)).toThrow(
      HttpException,
    );
  });

  it('rotates refresh token atomically, preserves device metadata, detects reuse, and blocks deleted users', async () => {
    const otpSecurity = new OtpSecurityService();
    const jwtService = new JwtTokenService(TEST_JWT_SECRET);
    const smsProvider: SmsProvider = { sendOtp: vi.fn() };

    const userId = randomUUID();
    const storeId = randomUUID();
    const token1 = otpSecurity.generateRefreshToken();
    let userDeletedAt: Date | null = null;

    interface SessionRow {
      id: string;
      userId: string;
      deviceId: string;
      tokenHash: string;
      platform: 'ANDROID';
      fcmToken: string | null;
      ramMb: number | null;
      androidApiLevel: number | null;
      abi: string | null;
      manufacturer: string | null;
      expiresAt: Date;
      revokedAt: Date | null;
    }

    const sessions: SessionRow[] = [
      {
        id: randomUUID(),
        userId,
        deviceId: 'device-a',
        tokenHash: otpSecurity.hashOpaqueToken(token1),
        platform: 'ANDROID',
        fcmToken: 'fcm-token-xyz-123456',
        ramMb: 4096,
        androidApiLevel: 34,
        abi: 'arm64-v8a',
        manufacturer: 'Xiaomi',
        expiresAt: new Date(Date.now() + 3600_000),
        revokedAt: null,
      },
    ];

    const tx = {
      refreshSession: {
        findFirst: vi.fn().mockImplementation(async ({ where }: { where: { tokenHash: string } }) => {
          const found = sessions.find((s) => s.tokenHash === where.tokenHash);
          if (!found) return null;
          return {
            ...found,
            user: { id: userId, role: 'OWNER' as const, deletedAt: userDeletedAt },
          };
        }),
        updateMany: vi.fn().mockImplementation(
          async ({
            where,
            data,
          }: {
            where: { id?: string; userId?: string; deviceId?: string; revokedAt?: null };
            data: { revokedAt?: Date; fcmToken?: null };
          }) => {
            let count = 0;
            for (const row of sessions) {
              if (where.id && row.id !== where.id) continue;
              if (where.userId && row.userId !== where.userId) continue;
              if (where.deviceId && row.deviceId !== where.deviceId) continue;
              if (where.revokedAt === null && row.revokedAt !== null) continue;
              if (data.revokedAt) row.revokedAt = data.revokedAt;
              if (data.fcmToken === null) row.fcmToken = null;
              count += 1;
            }
            return { count };
          },
        ),
        create: vi.fn().mockImplementation(async ({ data }: { data: Omit<SessionRow, 'id' | 'revokedAt'> }) => {
          const next: SessionRow = { id: randomUUID(), revokedAt: null, ...data };
          sessions.push(next);
          return next;
        }),
      },
      store: { findFirst: vi.fn().mockResolvedValue({ id: storeId }) },
    };

    const prisma = {
      withSystem: async <T>(fn: (client: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const controller = new AuthController(prisma, otpSecurity, jwtService, smsProvider);

    // 1. Valid rotation preserves FCM token & device capability metadata
    const rotated = await controller.refresh({ refreshToken: token1, deviceId: 'device-a' });
    expect(rotated.accessToken).toBeTruthy();
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.revokedAt).not.toBeNull();
    expect(sessions[1]?.fcmToken).toBe('fcm-token-xyz-123456');
    expect(sessions[1]?.ramMb).toBe(4096);
    expect(sessions[1]?.androidApiLevel).toBe(34);
    expect(sessions[1]?.abi).toBe('arm64-v8a');
    expect(sessions[1]?.manufacturer).toBe('Xiaomi');

    // 2. Reusing the already-rotated token1 revokes the entire active family (including token2!)
    await expect(
      controller.refresh({ refreshToken: token1, deviceId: 'device-a' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(sessions[1]?.revokedAt).not.toBeNull();
    expect(sessions[1]?.fcmToken).toBeNull();

    // 3. Presenting token2 now also fails
    await expect(
      controller.refresh({ refreshToken: rotated.refreshToken, deviceId: 'device-a' }),
    ).rejects.toThrow(UnauthorizedException);

    // 4. Soft-deleted user cannot refresh even with an unrevoked token
    const token3 = otpSecurity.generateRefreshToken();
    sessions.push({
      id: randomUUID(),
      userId,
      deviceId: 'device-a',
      tokenHash: otpSecurity.hashOpaqueToken(token3),
      platform: 'ANDROID',
      fcmToken: null,
      ramMb: null,
      androidApiLevel: null,
      abi: null,
      manufacturer: null,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });
    userDeletedAt = new Date();
    await expect(
      controller.refresh({ refreshToken: token3, deviceId: 'device-a' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('OA-C4 MeController DPDP export and account deletion', () => {
  it('exports personal data with masked phone and anonymizes/revokes sessions on deletion', async () => {
    const userId = randomUUID();
    const storeId = randomUUID();
    let userRow = {
      id: userId,
      phone: '+919876543210',
      name: 'Ravi Kumar',
      role: 'OWNER' as const,
      isAgeVerified18: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      deletedAt: null as Date | null,
    };
    const revokedSessions = vi.fn().mockResolvedValue({ count: 2 });
    const deletedAddresses = vi.fn().mockResolvedValue({ count: 1 });
    const suspendedStore = vi.fn().mockResolvedValue({ id: storeId });
    const auditCreate = vi.fn().mockResolvedValue({ id: randomUUID() });

    const tx = {
      user: {
        findUnique: vi.fn().mockImplementation(async () => userRow),
        update: vi.fn().mockImplementation(
          async ({ data }: { data: { deletedAt: Date; name: null; phone: string } }) => {
            userRow = { ...userRow, ...data };
            return userRow;
          },
        ),
      },
      consentRecord: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: randomUUID(),
            purpose: 'PRIVACY_POLICY',
            version: '1.0',
            language: 'en',
            granted: true,
            recordedAt: new Date('2026-12-01T00:00:00.000Z'),
          },
        ]),
      },
      customerAddress: {
        findMany: vi.fn().mockResolvedValue([]),
        deleteMany: deletedAddresses,
      },
      store: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: storeId,
            slug: 'ravi-stores',
            name: 'Ravi Stores',
            vertical: 'GROCERY',
            status: 'LIVE',
            addressLine: '12 Main Rd',
            city: 'Bengaluru',
            pincode: '560041',
            upiId: 'ravi@upi',
            fssaiNumber: '11223344556677',
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
          },
        ]),
        update: suspendedStore,
      },
      order: { findMany: vi.fn().mockResolvedValue([]) },
      refreshSession: { updateMany: revokedSessions },
      auditLog: { create: auditCreate },
    };

    const prisma = {
      withSystem: async <T>(fn: (client: unknown) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const controller = new MeController(prisma);
    const actor = { sub: userId, role: 'OWNER' as const, deviceId: 'dev-1', storeId };

    const exported = await controller.exportPersonalData(actor);
    expect(exported.user.phoneMasked).toBe('98XXXX3210');
    expect(exported.consents).toHaveLength(1);
    expect(exported.ownedStores).toHaveLength(1);

    const deletion = await controller.deleteAccount(actor);
    expect(deletion.deleted).toBe(true);
    expect(deletion.anonymized).toBe(true);
    expect(deletion.sessionsRevoked).toBe(true);
    expect(userRow.phone).toBe(`deleted:${userId}`);
    expect(userRow.name).toBeNull();
    expect(userRow.deletedAt).not.toBeNull();
    expect(deletedAddresses).toHaveBeenCalledTimes(1);
    expect(revokedSessions).toHaveBeenCalledTimes(1);
    expect(suspendedStore).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: storeId },
        data: { isOpenNow: false, status: 'SUSPENDED' },
      }),
    );
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });
});
