import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { isDevToolsEnabled } from '../env-security';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_PHONE_LIMIT_PER_15M = 3;
export const OTP_IP_LIMIT_PER_15M = 20;
export const OTP_VERIFY_PHONE_LIMIT_PER_15M = 10;
export const OTP_VERIFY_IP_LIMIT_PER_15M = 40;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_BUCKET_KEYS = 10_000;

@Injectable()
export class OtpSecurityService {
  private readonly phoneBuckets = new Map<string, number[]>();
  private readonly ipBuckets = new Map<string, number[]>();
  private readonly verifyPhoneBuckets = new Map<string, number[]>();
  private readonly verifyIpBuckets = new Map<string, number[]>();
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
    this.assertBucketPair(
      this.phoneBuckets,
      phone,
      OTP_PHONE_LIMIT_PER_15M,
      'OTP_PHONE_RATE_LIMITED',
      'Too many OTP requests for this phone.',
      this.ipBuckets,
      ipAddress,
      OTP_IP_LIMIT_PER_15M,
      'OTP_IP_RATE_LIMITED',
      'Too many OTP requests from this network.',
      nowMs,
    );
  }

  assertVerifyRateLimit(phone: string, ipAddress: string, nowMs = Date.now()): void {
    this.assertBucketPair(
      this.verifyPhoneBuckets,
      phone,
      OTP_VERIFY_PHONE_LIMIT_PER_15M,
      'OTP_VERIFY_PHONE_RATE_LIMITED',
      'Too many OTP verification attempts for this phone.',
      this.verifyIpBuckets,
      ipAddress,
      OTP_VERIFY_IP_LIMIT_PER_15M,
      'OTP_VERIFY_IP_RATE_LIMITED',
      'Too many OTP verification attempts from this network.',
      nowMs,
    );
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

  private assertBucketPair(
    primaryStore: Map<string, number[]>,
    primaryKey: string,
    primaryLimit: number,
    primaryCode: string,
    primaryMessage: string,
    secondaryStore: Map<string, number[]>,
    secondaryKey: string,
    secondaryLimit: number,
    secondaryCode: string,
    secondaryMessage: string,
    nowMs: number,
  ): void {
    const primaryRecent = this.getRecentHits(primaryStore, primaryKey, nowMs);
    if (primaryRecent.length >= primaryLimit) {
      throw new HttpException(
        { code: primaryCode, message: primaryMessage },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const secondaryRecent = this.getRecentHits(secondaryStore, secondaryKey, nowMs);
    if (secondaryRecent.length >= secondaryLimit) {
      throw new HttpException(
        { code: secondaryCode, message: secondaryMessage },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.recordHit(primaryStore, primaryKey, primaryRecent, nowMs);
    this.recordHit(secondaryStore, secondaryKey, secondaryRecent, nowMs);
  }

  private getRecentHits(store: Map<string, number[]>, key: string, nowMs: number): number[] {
    const cutoff = nowMs - RATE_WINDOW_MS;
    const recent = (store.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      store.delete(key);
    } else {
      store.set(key, recent);
    }
    return recent;
  }

  private recordHit(
    store: Map<string, number[]>,
    key: string,
    recent: number[],
    nowMs: number,
  ): void {
    if (!store.has(key) && store.size >= MAX_BUCKET_KEYS) {
      this.evictExpiredKeys(store, nowMs);
    }
    recent.push(nowMs);
    store.set(key, recent);
  }

  private evictExpiredKeys(store: Map<string, number[]>, nowMs: number): void {
    const cutoff = nowMs - RATE_WINDOW_MS;
    for (const [k, hits] of store.entries()) {
      const alive = hits.filter((ts) => ts > cutoff);
      if (alive.length === 0) {
        store.delete(k);
      } else {
        store.set(k, alive);
      }
    }
    if (store.size >= MAX_BUCKET_KEYS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }
  }
}
