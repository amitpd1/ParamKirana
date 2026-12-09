import { randomBytes } from 'node:crypto';

const MAX_BASE_SLUG_LENGTH = 48;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function slugifyStoreName(name: string): string {
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_BASE_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return normalized.length > 0 ? normalized : 'store';
}

export function buildCandidateSlug(baseSlug: string, attempt: number): string {
  if (attempt <= 0) {
    return baseSlug;
  }
  if (attempt <= 10) {
    return `${baseSlug}-${attempt + 1}`;
  }
  const suffix = randomBytes(3).toString('hex');
  return `${baseSlug}-${suffix}`;
}

export interface IstTodayRange {
  dateIst: string;
  startUtc: Date;
  endUtc: Date;
}

export function getIstTodayRangeUtc(now: Date = new Date()): IstTodayRange {
  const istShiftedMs = now.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istShiftedMs);
  const year = istDate.getUTCFullYear();
  const month = istDate.getUTCMonth();
  const day = istDate.getUTCDate();

  const startIstAsUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0);
  const startUtc = new Date(startIstAsUtcMs - IST_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + DAY_MS);

  const monthStr = String(month + 1).padStart(2, '0');
  const dayStr = String(day).padStart(2, '0');

  return {
    dateIst: `${year}-${monthStr}-${dayStr}`,
    startUtc,
    endUtc,
  };
}
