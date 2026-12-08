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
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.prisma.withSystem((tx) =>
      tx.otpChallenge.create({
        data: {
          phone: body.phone,
          codeHash,
          purpose: body.purpose,
          expiresAt,
          ipHash,
        },
      }),
    );

    this.otpSecurity.recordDevOtp(body.phone, code);
    await this.smsProvider.sendOtp(body.phone, code);

    appLogger.info({ phoneMasked: maskPhone(body.phone), purpose: body.purpose }, 'OTP issued');
    return { sent: true, expiresInSeconds: Math.round(OTP_TTL_MS / 1000) };
  }

  @Post('otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(OtpVerifySchema)) body: ReturnType<typeof OtpVerifySchema.parse>,
  ) {
    const now = new Date();
    const challenge = await this.prisma.withSystem((tx) =>
      tx.otpChallenge.findFirst({
        where: {
          phone: body.phone,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      }),
    );

    if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedException('OTP expired or maximum attempts reached');
    }

    const isValid = this.otpSecurity.verifyCodeHash(body.code, challenge.codeHash);
    if (!isValid) {
      await this.prisma.withSystem((tx) =>
        tx.otpChallenge.update({
          where: { id: challenge.id },
          data: { attempts: { increment: 1 } },
        }),
      );
      throw new UnauthorizedException('Invalid OTP code');
    }

    const refreshToken = this.otpSecurity.generateRefreshToken();
    const refreshTtlSec = Number(process.env['JWT_REFRESH_TTL_SECONDS'] ?? 2_592_000);

    const { user, primaryStoreId } = await this.prisma.withSystem(async (tx) => {
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: now },
      });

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
          expiresAt: new Date(Date.now() + refreshTtlSec * 1000),
        },
      });

      const ownedStore = await tx.store.findFirst({
        where: { ownerUserId: savedUser.id },
        select: { id: true },
      });

      return { user: savedUser, primaryStoreId: ownedStore?.id };
    });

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

    const session = await this.prisma.withSystem((tx) =>
      tx.refreshSession.findFirst({
        where: {
          tokenHash,
          deviceId: body.deviceId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        include: { user: true },
      }),
    );

    if (!session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const ownedStore = await this.prisma.withSystem(async (tx) => {
      await tx.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: now },
      });
      await tx.refreshSession.create({
        data: {
          userId: session.userId,
          deviceId: body.deviceId,
          tokenHash: this.otpSecurity.hashOpaqueToken(newRefreshToken),
          platform: session.platform,
          fcmToken: session.fcmToken,
          expiresAt: new Date(Date.now() + refreshTtlSec * 1000),
        },
      });
      return tx.store.findFirst({
        where: { ownerUserId: session.userId },
        select: { id: true },
      });
    });

    const accessToken = await this.jwtService.signAccessToken({
      sub: session.user.id,
      role: session.user.role,
      deviceId: body.deviceId,
      ...(ownedStore?.id ? { storeId: ownedStore.id } : {}),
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
