import { Injectable, UnauthorizedException } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@paramkirana/shared';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  deviceId: string;
  storeId?: string;
}

@Injectable()
export class JwtTokenService {
  private readonly secretKey: Uint8Array;
  private readonly accessTtlSeconds: number;

  constructor(secret?: string, accessTtlSeconds?: number) {
    const rawSecret =
      secret ??
      process.env['JWT_SECRET'] ??
      'dev-only-change-me-to-at-least-32-random-bytes-12345';
    this.secretKey = new TextEncoder().encode(rawSecret);
    this.accessTtlSeconds =
      accessTtlSeconds ?? Number(process.env['JWT_ACCESS_TTL_SECONDS'] ?? 900);
  }

  async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return new SignJWT({
      role: payload.role,
      deviceId: payload.deviceId,
      ...(payload.storeId ? { storeId: payload.storeId } : {}),
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(`${this.accessTtlSeconds}s`)
      .sign(this.secretKey);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const { payload } = await jwtVerify(token, this.secretKey);
      const sub = payload.sub;
      const role = payload['role'];
      const deviceId = payload['deviceId'];
      const storeId = payload['storeId'];

      if (
        typeof sub !== 'string' ||
        typeof role !== 'string' ||
        typeof deviceId !== 'string'
      ) {
        throw new UnauthorizedException('Malformed token claims');
      }

      return {
        sub,
        role: role as UserRole,
        deviceId,
        ...(typeof storeId === 'string' ? { storeId } : {}),
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
