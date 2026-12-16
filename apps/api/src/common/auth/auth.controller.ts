import {
  Body,
  Controller,
  Inject,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  OtpRequestSchema,
  OtpVerifySchema,
  RefreshTokenSchema,
  maskPhone,
} from '@paramkirana/shared';
import { SMS_PROVIDER, type SmsProvider } from '../../adapters/interfaces';
import { appLogger } from '../logger';
import { PrismaService } from '../prisma.service';
import { ZodValidationPipe } from '../zod-validation.pipe';
import { type AccessTokenPayload, JwtTokenService } from './jwt.service';
import { CurrentUser, JwtAuthGuard } from './auth.guard';
import { OTP_MAX_ATTEMPTS, OTP_TTL_MS, OtpSecurityService } from './otp.service';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpSecurity: OtpSecurityService,
    private readonly jwtService: JwtTokenService,
    @Inject(SMS_PROVIDER) private readonly smsProvider: SmsProvider,
  ) {}

  @Post('otp/request')
  async requestOtp(
    @Body(new ZodValidationPipe(OtpRequestSchema)) body: ReturnType<typeof OtpRequestSchema.parse>,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip ?? 'unknown';
    this.otpSecurity.assertRateLimit(body.phone, ipAddress);

    const code = this.otpSecurity.generateSixDigitCode();
    const codeHash = this.otpSecurity.hashCode(code);
    const ipHash = this.otpSecurity.hashOpaqueToken(ipAddress);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await this.prisma.withSystem(async (tx) => {
      // Invalidate prior unconsumed OTPs for the same phone & purpose before issuing a new one.
      await tx.otpChallenge.updateMany({
        where: {
          phone: body.phone,
          purpose: body.purpose,
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      await tx.otpChallenge.create({
        data: {
          phone: body.phone,
          codeHash,
          purpose: body.purpose,
          expiresAt,
          ipHash,
        },
      });
    });

    this.otpSecurity.recordDevOtp(body.phone, code);
    await this.smsProvider.sendOtp(body.phone, code);

    appLogger.info({ phoneMasked: maskPhone(body.phone), purpose: body.purpose }, 'OTP issued');
    return { sent: true, expiresInSeconds: Math.round(OTP_TTL_MS / 1000) };
  }

  @Post('otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(OtpVerifySchema)) body: ReturnType<typeof OtpVerifySchema.parse>,
    @Req() req?: Request,
  ) {
    const ipAddress = req?.ip ?? 'unknown';
    this.otpSecurity.assertVerifyRateLimit(body.phone, ipAddress);

    const now = new Date();
    const refreshToken = this.otpSecurity.generateRefreshToken();
    const refreshTtlSec = Number(process.env['JWT_REFRESH_TTL_SECONDS'] ?? 2_592_000);

    type VerifyOutcome =
      | { ok: false; reason: 'EXPIRED_OR_MAX_ATTEMPTS' | 'INVALID_CODE' | 'ACCOUNT_DELETED' }
      | {
          ok: true;
          user: {
            id: string;
            role: 'CUSTOMER' | 'OWNER' | 'STAFF' | 'ADMIN';
            name: string | null;
            phone: string;
          };
          primaryStoreId: string | undefined;
        };

    const outcome: VerifyOutcome = await this.prisma.withSystem(async (tx) => {
      const challenge = await tx.otpChallenge.findFirst({
        where: {
          phone: body.phone,
          purpose: body.purpose,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) {
        return { ok: false, reason: 'EXPIRED_OR_MAX_ATTEMPTS' };
      }

      const isValid = this.otpSecurity.verifyCodeHash(body.code, challenge.codeHash);
      if (!isValid) {
        // Atomic conditional increment so concurrent wrong guesses cannot exceed OTP_MAX_ATTEMPTS.
        const incremented = await tx.otpChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
            attempts: { lt: OTP_MAX_ATTEMPTS },
          },
          data: { attempts: { increment: 1 } },
        });
        return {
          ok: false,
          reason: incremented.count === 1 ? 'INVALID_CODE' : 'EXPIRED_OR_MAX_ATTEMPTS',
        };
      }

      // Atomic conditional consume prevents single-OTP replay and races with failed-attempt exhaustion.
      const consumed = await tx.otpChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: { lt: OTP_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        return { ok: false, reason: 'EXPIRED_OR_MAX_ATTEMPTS' };
      }

      const existingUser = await tx.user.findUnique({
        where: { phone: body.phone },
        select: { id: true, deletedAt: true },
      });
      if (existingUser?.deletedAt) {
        return { ok: false, reason: 'ACCOUNT_DELETED' };
      }

      const savedUser = await tx.user.upsert({
        where: { phone: body.phone },
        update: {
          isAgeVerified18: true,
          ...(body.name ? { name: body.name } : {}),
        },
        create: {
          phone: body.phone,
          name: body.name ?? null,
          role: 'CUSTOMER',
          isAgeVerified18: true,
        },
      });

      await tx.consentRecord.create({
        data: {
          userId: savedUser.id,
          purpose: 'PRIVACY_POLICY',
          version: body.consentVersion,
          language: body.language,
          granted: true,
        },
      });

      await tx.refreshSession.create({
        data: {
          userId: savedUser.id,
          deviceId: body.deviceId,
          tokenHash: this.otpSecurity.hashOpaqueToken(refreshToken),
          platform: body.platform,
          expiresAt: new Date(now.getTime() + refreshTtlSec * 1000),
        },
      });

      const ownedStore = await tx.store.findFirst({
        where: { ownerUserId: savedUser.id },
        select: { id: true },
      });

      return { ok: true, user: savedUser, primaryStoreId: ownedStore?.id };
    });

    if (!outcome.ok) {
      if (outcome.reason === 'INVALID_CODE') {
        throw new UnauthorizedException('Invalid OTP code');
      }
      if (outcome.reason === 'ACCOUNT_DELETED') {
        throw new UnauthorizedException({
          code: 'ACCOUNT_DELETED',
          message: 'This account has been deleted.',
        });
      }
      throw new UnauthorizedException('OTP expired or maximum attempts reached');
    }

    const { user, primaryStoreId } = outcome;
    const accessToken = await this.jwtService.signAccessToken({
      sub: user.id,
      role: user.role,
      deviceId: body.deviceId,
      ...(primaryStoreId ? { storeId: primaryStoreId } : {}),
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        role: user.role,
        name: user.name,
        phoneMasked: maskPhone(user.phone),
        storeId: primaryStoreId ?? null,
      },
    };
  }

  @Post('refresh')
  async refresh(
    @Body(new ZodValidationPipe(RefreshTokenSchema))
    body: ReturnType<typeof RefreshTokenSchema.parse>,
  ) {
    const tokenHash = this.otpSecurity.hashOpaqueToken(body.refreshToken);
    const now = new Date();
    const newRefreshToken = this.otpSecurity.generateRefreshToken();
    const refreshTtlSec = Number(process.env['JWT_REFRESH_TTL_SECONDS'] ?? 2_592_000);

    type RefreshOutcome =
      | { ok: false; reason: 'INVALID' | 'REUSED' | 'EXPIRED_OR_DELETED' }
      | {
          ok: true;
          user: { id: string; role: 'CUSTOMER' | 'OWNER' | 'STAFF' | 'ADMIN' };
          primaryStoreId: string | undefined;
        };

    const outcome: RefreshOutcome = await this.prisma.withSystem(async (tx) => {
      const session = await tx.refreshSession.findFirst({
        where: { tokenHash },
        include: { user: true },
      });

      if (!session || session.deviceId !== body.deviceId) {
        return { ok: false, reason: 'INVALID' };
      }

      // Reuse detection: if an already-revoked token is presented, revoke the entire device session family.
      if (session.revokedAt !== null) {
        await tx.refreshSession.updateMany({
          where: {
            userId: session.userId,
            deviceId: session.deviceId,
            revokedAt: null,
          },
          data: { revokedAt: now, fcmToken: null },
        });
        appLogger.warn(
          { userId: session.userId, deviceId: session.deviceId },
          'Refresh token reuse detected; revoked active device sessions',
        );
        return { ok: false, reason: 'REUSED' };
      }

      if (session.expiresAt <= now || session.user.deletedAt !== null) {
        return { ok: false, reason: 'EXPIRED_OR_DELETED' };
      }

      // Atomic single-use rotation prevents concurrent refresh calls from minting two chains.
      const revoked = await tx.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count !== 1) {
        await tx.refreshSession.updateMany({
          where: {
            userId: session.userId,
            deviceId: session.deviceId,
            revokedAt: null,
          },
          data: { revokedAt: now, fcmToken: null },
        });
        appLogger.warn(
          { userId: session.userId, deviceId: session.deviceId },
          'Concurrent refresh token replay detected; revoked active device sessions',
        );
        return { ok: false, reason: 'REUSED' };
      }

      await tx.refreshSession.create({
        data: {
          userId: session.userId,
          deviceId: body.deviceId,
          tokenHash: this.otpSecurity.hashOpaqueToken(newRefreshToken),
          platform: session.platform,
          fcmToken: session.fcmToken,
          ramMb: session.ramMb,
          androidApiLevel: session.androidApiLevel,
          abi: session.abi,
          manufacturer: session.manufacturer,
          expiresAt: new Date(now.getTime() + refreshTtlSec * 1000),
        },
      });

      const ownedStore = await tx.store.findFirst({
        where: { ownerUserId: session.userId },
        select: { id: true },
      });

      return { ok: true, user: session.user, primaryStoreId: ownedStore?.id };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const accessToken = await this.jwtService.signAccessToken({
      sub: outcome.user.id,
      role: outcome.user.role,
      deviceId: body.deviceId,
      ...(outcome.primaryStoreId ? { storeId: outcome.primaryStoreId } : {}),
    });

    return { accessToken, refreshToken: newRefreshToken };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentUser() user: AccessTokenPayload) {
    await this.prisma.withSystem((tx) =>
      tx.refreshSession.updateMany({
        where: { userId: user.sub, deviceId: user.deviceId, revokedAt: null },
        data: { revokedAt: new Date(), fcmToken: null },
      }),
    );
    return { loggedOut: true };
  }
}
