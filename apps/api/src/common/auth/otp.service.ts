import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { isDevToolsEnabled } from '../env-security';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_PHONE_LIMIT_PER_15M = 3;
export const OTP_IP_LIMIT_PER_15M = 20;
const RATE_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class OtpSecurityService {
  private readonly phoneBuckets = new Map<string, number[]>();
  private readonly ipBuckets = new Map<string, number[]>();
  private readonly devLastOtpByPhone = new Map<string, string>();

  generateSixDigitCode(): string {
    return String(randomInt(100000, 1000000));
  }

  hashCode(code: string, salt = randomBytes(16).toString('hex')): string {
    const digest = createHash('sha256').update(`${salt}:${code}`).digest('hex');
    return `${salt}:${digest}`;
  }

  verifyCodeHash(code: string, storedHash: string): boolean {
    const [salt, expectedHex] = storedHash.split(':');
    if (!salt || !expectedHex) return false;
    const actualHex = createHash('sha256').update(`${salt}:${code}`).digest('hex');
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(actualHex, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  hashOpaqueToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  assertRateLimit(phone: string, ipAddress: string, nowMs = Date.now()): void {
    const phoneHits = this.pruneAndRecord(this.phoneBuckets, phone, nowMs, OTP_PHONE_LIMIT_PER_15M);
    if (!phoneHits) {
      throw new HttpException(
        { code: 'OTP_PHONE_RATE_LIMITED', message: 'Too many OTP requests for this phone.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const ipHits = this.pruneAndRecord(this.ipBuckets, ipAddress, nowMs, OTP_IP_LIMIT_PER_15M);
    if (!ipHits) {
      throw new HttpException(
        { code: 'OTP_IP_RATE_LIMITED', message: 'Too many OTP requests from this network.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordDevOtp(phone: string, code: string): void {
    if (isDevToolsEnabled()) {
      this.devLastOtpByPhone.set(phone, code);
    }
  }

  getDevLastOtp(phone: string): string | undefined {
    if (!isDevToolsEnabled()) {
      return undefined;
    }
    return this.devLastOtpByPhone.get(phone);
  }

  private pruneAndRecord(
    store: Map<string, number[]>,
    key: string,
    nowMs: number,
    limit: number,
  ): boolean {
    const cutoff = nowMs - RATE_WINDOW_MS;
    const recent = (store.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= limit) {
      store.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    store.set(key, recent);
    return true;
  }
}
