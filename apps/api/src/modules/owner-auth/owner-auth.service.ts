import { Injectable } from '@nestjs/common';
import { type RegisterDeviceTokenSchema } from '@paramkirana/shared';
import type { z } from 'zod';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { OtpSecurityService } from '../../common/auth/otp.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';

export type RegisterDeviceTokenInput = z.infer<typeof RegisterDeviceTokenSchema>;

export interface RegisterDeviceTokenResult {
  registered: true;
  deviceId: string;
  platform: 'ANDROID' | 'IOS' | 'WEB';
  updatedSessions: number;
}

@Injectable()
export class OwnerAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpSecurity: OtpSecurityService,
  ) {}

  async registerDeviceToken(
    user: AccessTokenPayload,
    input: RegisterDeviceTokenInput,
  ): Promise<RegisterDeviceTokenResult> {
    const refreshTtlSec = Number(process.env['JWT_REFRESH_TTL_SECONDS'] ?? 2_592_000);

    const updatedSessions = await this.prisma.withSystem(async (tx) => {
      const updateResult = await tx.refreshSession.updateMany({
        where: {
          userId: user.sub,
          deviceId: input.deviceId,
          revokedAt: null,
        },
        data: {
          fcmToken: input.fcmToken,
          platform: input.platform,
          ...(input.ramMb !== undefined ? { ramMb: input.ramMb } : {}),
          ...(input.androidApiLevel !== undefined
            ? { androidApiLevel: input.androidApiLevel }
            : {}),
          ...(input.abi !== undefined ? { abi: input.abi } : {}),
          ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
        },
      });

      if (updateResult.count > 0) {
        return updateResult.count;
      }

      const opaqueToken = this.otpSecurity.generateRefreshToken();
      await tx.refreshSession.create({
        data: {
          userId: user.sub,
          deviceId: input.deviceId,
          tokenHash: this.otpSecurity.hashOpaqueToken(opaqueToken),
          fcmToken: input.fcmToken,
          platform: input.platform,
          ramMb: input.ramMb ?? null,
          androidApiLevel: input.androidApiLevel ?? null,
          abi: input.abi ?? null,
          manufacturer: input.manufacturer ?? null,
          expiresAt: new Date(Date.now() + refreshTtlSec * 1000),
        },
      });
      return 1;
    });

    appLogger.info(
      {
        userId: user.sub,
        deviceId: input.deviceId,
        platform: input.platform,
        ramMb: input.ramMb ?? null,
        androidApiLevel: input.androidApiLevel ?? null,
      },
      'Owner device push token registered',
    );

    return {
      registered: true,
      deviceId: input.deviceId,
      platform: input.platform,
      updatedSessions,
    };
  }
}
