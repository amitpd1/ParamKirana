import { describe, expect, it } from 'vitest';
import { formatInrFromPaise, formatIstDateTime, maskPhone } from './formatters.js';

describe('formatters', () => {
  it('formats paise into Indian INR grouping accurately', () => {
    expect(formatInrFromPaise(0)).toBe('₹0');
    expect(formatInrFromPaise(2850)).toBe('₹28.50');
    expect(formatInrFromPaise(100000)).toBe('₹1,000');
    expect(formatInrFromPaise(12500000)).toBe('₹1,25,000');
    expect(formatInrFromPaise(1000000000)).toBe('₹1,00,00,000');
    expect(formatInrFromPaise(-550)).toBe('-₹5.50');
  });

  it('masks Indian phone numbers without exposing middle digits', () => {
    expect(maskPhone('+919876543210')).toBe('98XXXX3210');
    expect(maskPhone('9876543210')).toBe('98XXXX3210');
    expect(maskPhone('123')).toBe('XXXXXX');
  });

  it('formats UTC timestamps in Asia/Kolkata', () => {
    const formatted = formatIstDateTime('2026-12-08T10:30:00.000Z');
    expect(formatted).toContain('08');
    expect(formatted).toContain('2026');
    expect(formatted.toLowerCase()).toContain('4:00');
  });
});
