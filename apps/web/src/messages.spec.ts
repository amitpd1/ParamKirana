import { describe, expect, it } from 'vitest';
import {
  formatInrFromPaise,
  formatIstDateTime,
  formatMeasureLabel,
} from './lib/formatters';
import {
  type MessageKey,
  createTranslator,
  extractPlaceholders,
  normalizeLocale,
  t,
} from './lib/i18n';
import en from './messages/en.json';
import kn from './messages/kn.json';

describe('web i18n messages & formatters', () => {
  it('keeps identical keys between English and Kannada message files', () => {
    expect(Object.keys(kn).sort()).toEqual(Object.keys(en).sort());
  });

  it('keeps non-empty values and matching interpolation placeholders across locales', () => {
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(en[key].trim().length, `en.${key} must not be empty`).toBeGreaterThan(0);
      expect(kn[key].trim().length, `kn.${key} must not be empty`).toBeGreaterThan(0);
      expect(extractPlaceholders(kn[key]), `placeholder mismatch for ${key}`).toEqual(
        extractPlaceholders(en[key]),
      );
    }
  });

  it('normalizes locales and interpolates parameters safely', () => {
    expect(normalizeLocale('kn-IN')).toBe('kn');
    expect(normalizeLocale('EN')).toBe('en');
    expect(normalizeLocale('hi-IN')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');

    expect(
      t('en', 'storefront.fulfillment.minOrder', { amount: formatInrFromPaise(25_000) }),
    ).toBe('Min. order ₹250');

    const knTr = createTranslator('kn');
    expect(knTr('payment.trustNotice')).toBe(kn['payment.trustNotice']);
  });

  it('formats Indian INR grouping, IST timestamps, and loose-item measures', () => {
    expect(formatInrFromPaise(12_500_000)).toBe('₹1,25,000');
    expect(formatInrFromPaise(2850)).toBe('₹28.50');
    expect(formatIstDateTime('2026-12-18T03:30:00.000Z')).toContain('9:00');

    expect(formatMeasureLabel(250, 'WEIGHT', 'en')).toBe('250 g');
    expect(formatMeasureLabel(1000, 'WEIGHT', 'en')).toBe('1 kg');
    expect(formatMeasureLabel(500, 'VOLUME', 'en')).toBe('500 ml');
    expect(formatMeasureLabel(1500, 'VOLUME', 'en')).toBe('1.5 L');
    expect(formatMeasureLabel(500, 'WEIGHT', 'kn')).toBe('500 ಗ್ರಾಂ');
  });
});
