import { describe, expect, it } from 'vitest';
import { resolveEffectiveFlagValue } from '../../common/feature-flag-resolver.service';
import { buildCandidateSlug, getIstTodayRangeUtc, slugifyStoreName } from './slug.util';

describe('slug.util', () => {
  it('slugifies store names cleanly', () => {
    expect(slugifyStoreName("Ravi's Kirana & Provision Store")).toBe(
      'ravis-kirana-provision-store',
    );
    expect(slugifyStoreName('  Sri   Lakshmi   Mart!!  ')).toBe('sri-lakshmi-mart');
    expect(slugifyStoreName('ಶ್ರೀ ಲಕ್ಷ್ಮಿ ಸ್ಟೋರ್ಸ್')).toBe('store');
  });

  it('caps base slug length at 48 chars without trailing hyphen', () => {
    const longName = 'Sri Venkataramana Super Speciality Departmental Provision Mart Bengaluru';
    const slug = slugifyStoreName(longName);
    expect(slug.length).toBeLessThanOrEqual(48);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('generates collision suffixes deterministically then randomly', () => {
    expect(buildCandidateSlug('ravi-stores', 0)).toBe('ravi-stores');
    expect(buildCandidateSlug('ravi-stores', 1)).toBe('ravi-stores-2');
    expect(buildCandidateSlug('ravi-stores', 2)).toBe('ravi-stores-3');
    expect(buildCandidateSlug('ravi-stores', 11)).toMatch(/^ravi-stores-[0-9a-f]{6}$/);
  });

  it('computes exact IST (Asia/Kolkata) midnight boundaries in UTC', () => {
    // 2026-12-08 19:00 UTC is 2026-12-09 00:30 IST
    const range = getIstTodayRangeUtc(new Date('2026-12-08T19:00:00.000Z'));
    expect(range.dateIst).toBe('2026-12-09');
    expect(range.startUtc.toISOString()).toBe('2026-12-08T18:30:00.000Z');
    expect(range.endUtc.toISOString()).toBe('2026-12-09T18:30:00.000Z');
  });
});

describe('resolveEffectiveFlagValue', () => {
  it('follows global -> city -> store precedence and respects killSwitch', () => {
    const baseFlag = {
      key: 'ai_assistant_enabled',
      defaultValue: false,
      killSwitch: false,
      overrides: [
        { scopeType: 'CITY' as const, scopeId: 'Bengaluru', value: true },
        { scopeType: 'STORE' as const, scopeId: 'store-1', value: false },
      ],
    };

    expect(resolveEffectiveFlagValue(baseFlag, 'store-other', 'Mysuru')).toBe(false);
    expect(resolveEffectiveFlagValue(baseFlag, 'store-other', 'bengaluru')).toBe(true);
    expect(resolveEffectiveFlagValue(baseFlag, 'store-1', 'Bengaluru')).toBe(false);

    const killedFlag = { ...baseFlag, killSwitch: true };
    expect(resolveEffectiveFlagValue(killedFlag, 'store-other', 'Bengaluru')).toBe(false);
  });
});
