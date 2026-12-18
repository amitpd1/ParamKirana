import { formatInrFromPaise, formatIstDateTime, maskPhone } from '@paramkirana/shared';
import { type SupportedLocale, normalizeLocale, t } from './i18n';

export { formatInrFromPaise, formatIstDateTime, maskPhone };

/**
 * Formats a UTC Date or ISO string into a short Asia/Kolkata time string (e.g. "07:30 pm").
 */
export function formatIstTime(utcInput: Date | string): string {
  const date = typeof utcInput === 'string' ? new Date(utcInput) : utcInput;
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date input');
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats loose-item weight (grams) or volume (ml) into a clean localized label.
 */
export function formatMeasureLabel(
  amountBaseUnits: number,
  kind: 'WEIGHT' | 'VOLUME' = 'WEIGHT',
  locale?: SupportedLocale | string | null,
): string {
  if (!Number.isFinite(amountBaseUnits) || amountBaseUnits <= 0) {
    throw new RangeError('Measure amount must be a positive finite number');
  }
  const resolvedLocale = normalizeLocale(locale);
  if (amountBaseUnits >= 1000) {
    const major = Number((amountBaseUnits / 1000).toFixed(2));
    return t(resolvedLocale, kind === 'VOLUME' ? 'unit.litres' : 'unit.kilograms', {
      value: major,
    });
  }
  return t(resolvedLocale, kind === 'VOLUME' ? 'unit.millilitres' : 'unit.grams', {
    value: Math.round(amountBaseUnits),
  });
}
