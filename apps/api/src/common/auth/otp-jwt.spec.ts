import { describe, expect, it } from 'vitest';
import { JwtTokenService } from './jwt.service';
import { OtpSecurityService } from './otp.service';

describe('OTP & JWT security core', () => {
  it('generates 6-digit OTPs, hashes with per-code salt, and verifies cleanly', () => {
    const svc = new OtpSecurityService();
    const code = svc.generateSixDigitCode();
    expect(code).toMatch(/^\d{6}$/);

    const hashA = svc.hashCode(code);
    const hashB = svc.hashCode(code);
    expect(hashA).not.toBe(hashB);
    expect(svc.verifyCodeHash(code, hashA)).toBe(true);
    expect(svc.verifyCodeHash('000000', hashA)).toBe(false);
  });

  it('enforces phone rate limit (3 requests per 15 minutes)', () => {
    const svc = new OtpSecurityService();
    const t0 = 1_700_000_000_000;
    expect(() => svc.assertRateLimit('+919876543210', '10.0.0.1', t0)).not.toThrow();
    expect(() => svc.assertRateLimit('+919876543210', '10.0.0.1', t0 + 1000)).not.toThrow();
    expect(() => svc.assertRateLimit('+919876543210', '10.0.0.1', t0 + 2000)).not.toThrow();
    expect(() => svc.assertRateLimit('+919876543210', '10.0.0.1', t0 + 3000)).toThrow();
    // Allowed again after 15 minutes
    expect(() =>
      svc.assertRateLimit('+919876543210', '10.0.0.1', t0 + 15 * 60 * 1000 + 1),
    ).not.toThrow();
  });

  it('signs and verifies JWT access tokens with storeId and role claims', async () => {
    const jwt = new JwtTokenService('test-secret-key-at-least-32-chars-long!', 60);
    const token = await jwt.signAccessToken({
      sub: 'user-123',
      role: 'OWNER',
      deviceId: 'android-dev-1',
      storeId: 'store-456',
    });

    const verified = await jwt.verifyAccessToken(token);
    expect(verified).toEqual({
      sub: 'user-123',
      role: 'OWNER',
      deviceId: 'android-dev-1',
      storeId: 'store-456',
    });

    await expect(jwt.verifyAccessToken(`${token}tampered`)).rejects.toThrow();
  });
});
