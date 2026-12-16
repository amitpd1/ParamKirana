import { afterEach, describe, expect, it } from 'vitest';
import { JwtTokenService } from './auth/jwt.service';
import { OtpSecurityService } from './auth/otp.service';
import {
  isDevToolsEnabled,
  resolveDeliveryLinkSecret,
  resolveJwtSecret,
  validateRuntimeSecurityConfig,
} from './env-security';

const VALID_SECRET = '9f4a7c2e8b1d6a3f0e5c9b2a4d7e1f8c3a6b9d2e5f8a1c4b';

describe('env-security guards', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('secret resolution (no hardcoded fallbacks)', () => {
    it('rejects missing or empty JWT_SECRET', () => {
      expect(() => resolveJwtSecret(undefined, {})).toThrow(/JWT_SECRET is required/);
      expect(() => resolveJwtSecret(undefined, { JWT_SECRET: '   ' })).toThrow(
        /JWT_SECRET is required/,
      );
    });

    it('rejects JWT_SECRET shorter than 32 characters', () => {
      expect(() => resolveJwtSecret(undefined, { JWT_SECRET: 'too-short-secret' })).toThrow(
        /at least 32 characters/,
      );
    });

    it('rejects dev-only placeholder secrets outside development/test (including unset NODE_ENV and staging)', () => {
      const placeholder = 'dev-only-change-me-to-at-least-32-random-bytes-12345';
      expect(() =>
        resolveJwtSecret(undefined, { NODE_ENV: 'production', JWT_SECRET: placeholder }),
      ).toThrow(/placeholder/);
      expect(() =>
        resolveJwtSecret(undefined, { NODE_ENV: 'staging', JWT_SECRET: placeholder }),
      ).toThrow(/placeholder/);
      expect(() => resolveJwtSecret(undefined, { JWT_SECRET: placeholder })).toThrow(/placeholder/);

      expect(
        resolveJwtSecret(undefined, { NODE_ENV: 'development', JWT_SECRET: placeholder }),
      ).toBe(placeholder);
      expect(resolveJwtSecret(undefined, { NODE_ENV: 'test', JWT_SECRET: placeholder })).toBe(
        placeholder,
      );
    });

    it('throws when JwtTokenService is constructed without a secret or JWT_SECRET env var', () => {
      delete process.env['JWT_SECRET'];
      expect(() => new JwtTokenService()).toThrow(/JWT_SECRET is required/);
    });

    it('resolves DELIVERY_LINK_SECRET from explicit env or JWT_SECRET, never a hardcoded default', () => {
      expect(() => resolveDeliveryLinkSecret(undefined, {})).toThrow(/DELIVERY_LINK_SECRET/);
      expect(
        resolveDeliveryLinkSecret(undefined, { NODE_ENV: 'production', JWT_SECRET: VALID_SECRET }),
      ).toBe(VALID_SECRET);
      expect(
        resolveDeliveryLinkSecret(undefined, {
          NODE_ENV: 'production',
          DELIVERY_LINK_SECRET: VALID_SECRET,
        }),
      ).toBe(VALID_SECRET);
    });

    it('validateRuntimeSecurityConfig passes only when strong secrets and production providers are configured', () => {
      expect(() => validateRuntimeSecurityConfig({ NODE_ENV: 'production' })).toThrow();
      expect(() =>
        validateRuntimeSecurityConfig({
          NODE_ENV: 'production',
          JWT_SECRET: VALID_SECRET,
        }),
      ).toThrow(/SMS_PROVIDER/);
      expect(() =>
        validateRuntimeSecurityConfig({
          NODE_ENV: 'production',
          JWT_SECRET: VALID_SECRET,
          SMS_PROVIDER: 'mock',
          FCM_PROVIDER: 'fcm',
          WHATSAPP_PROVIDER: 'meta',
          VOICE_CALL_PROVIDER: 'exotel',
        }),
      ).toThrow(/SMS_PROVIDER/);
      expect(() =>
        validateRuntimeSecurityConfig({
          NODE_ENV: 'production',
          JWT_SECRET: VALID_SECRET,
          SMS_PROVIDER: 'msg91',
          FCM_PROVIDER: 'fcm',
          WHATSAPP_PROVIDER: 'meta',
          VOICE_CALL_PROVIDER: 'exotel',
        }),
      ).not.toThrow();
      expect(() =>
        validateRuntimeSecurityConfig({
          NODE_ENV: 'development',
          JWT_SECRET: VALID_SECRET,
        }),
      ).not.toThrow();
    });
  });

  describe('dev tools opt-in gating (fail-closed)', () => {
    it('stays OFF by default and in production, staging, typo, or unset NODE_ENV', () => {
      expect(isDevToolsEnabled({})).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'development' })).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'test' })).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'development', ENABLE_DEV_TOOLS: 'false' })).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'production', ENABLE_DEV_TOOLS: 'true' })).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'staging', ENABLE_DEV_TOOLS: 'true' })).toBe(false);
      expect(isDevToolsEnabled({ NODE_ENV: 'prod', ENABLE_DEV_TOOLS: 'true' })).toBe(false);
      expect(isDevToolsEnabled({ ENABLE_DEV_TOOLS: 'true' })).toBe(false);
    });

    it('enables dev tools ONLY when NODE_ENV is development/test AND ENABLE_DEV_TOOLS=true', () => {
      expect(isDevToolsEnabled({ NODE_ENV: 'development', ENABLE_DEV_TOOLS: 'true' })).toBe(true);
      expect(isDevToolsEnabled({ NODE_ENV: 'test', ENABLE_DEV_TOOLS: 'true' })).toBe(true);
    });

    it('OtpSecurityService does not store or expose dev OTPs unless dev tools are explicitly opted in', () => {
      const otpService = new OtpSecurityService();

      process.env['NODE_ENV'] = 'staging';
      process.env['ENABLE_DEV_TOOLS'] = 'true';
      otpService.recordDevOtp('+919876543210', '123456');
      expect(otpService.getDevLastOtp('+919876543210')).toBeUndefined();

      process.env['NODE_ENV'] = 'development';
      delete process.env['ENABLE_DEV_TOOLS'];
      otpService.recordDevOtp('+919876543210', '123456');
      expect(otpService.getDevLastOtp('+919876543210')).toBeUndefined();

      process.env['NODE_ENV'] = 'test';
      process.env['ENABLE_DEV_TOOLS'] = 'true';
      otpService.recordDevOtp('+919876543210', '654321');
      expect(otpService.getDevLastOtp('+919876543210')).toBe('654321');
    });
  });
});
