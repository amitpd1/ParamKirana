import { type StoreHours, StoreHoursSchema } from '@paramkirana/shared';

type DayKey = keyof StoreHours;

const WEEKDAY_TO_KEY: Readonly<Record<string, DayKey>> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

const PREVIOUS_DAY: Readonly<Record<DayKey, DayKey>> = {
  mon: 'sun',
  tue: 'mon',
  wed: 'tue',
  thu: 'wed',
  fri: 'thu',
  sat: 'fri',
  sun: 'sat',
};

const IST_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function parseHHMMToMinutes(value: string): number {
  const [hoursStr, minutesStr] = value.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  return hours * 60 + minutes;
}

function getIstDayAndMinutes(nowUtc: Date): { dayKey: DayKey; minutes: number } {
  const parts = IST_FORMATTER.formatToParts(nowUtc);
  const weekdayPart = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';

  const dayKey = WEEKDAY_TO_KEY[weekdayPart] ?? 'mon';
  const hour = Number(hourPart) % 24;
  const minute = Number(minutePart);
  return { dayKey, minutes: hour * 60 + minute };
}

export function parseStoreHours(hoursJson: unknown): StoreHours | null {
  const parsed = StoreHoursSchema.safeParse(hoursJson);
  return parsed.success ? parsed.data : null;
}

/**
 * Computes whether a store is open right now in Asia/Kolkata (IST).
 * Manual `isOpenNow === false` always overrides scheduled hours (e.g. lunch break or holiday).
 * Empty or unconfigured `hoursJson` falls back to `manualIsOpenNow`.
 */
export function computeStoreOpenNow(
  manualIsOpenNow: boolean,
  hoursJson: unknown,
  nowUtc: Date = new Date(),
): boolean {
  if (!manualIsOpenNow) {
    return false;
  }

  const hours = parseStoreHours(hoursJson);
  if (!hours) {
    return manualIsOpenNow;
  }

  const { dayKey, minutes: currentMinutes } = getIstDayAndMinutes(nowUtc);
  const today = hours[dayKey];

  if (today.open) {
    const openMinutes = parseHHMMToMinutes(today.openTime);
    const closeMinutes = parseHHMMToMinutes(today.closeTime);

    if (openMinutes === closeMinutes) {
      return true;
    }

    if (openMinutes < closeMinutes) {
      if (currentMinutes >= openMinutes && currentMinutes < closeMinutes) {
        return true;
      }
    } else if (currentMinutes >= openMinutes) {
      // Overnight schedule starting today (e.g. 20:00 -> 02:00)
      return true;
    }
  }

  // Check spillover from yesterday's overnight schedule (e.g. yesterday 20:00 -> today 02:00)
  const yesterday = hours[PREVIOUS_DAY[dayKey]];
  if (yesterday.open) {
    const prevOpen = parseHHMMToMinutes(yesterday.openTime);
    const prevClose = parseHHMMToMinutes(yesterday.closeTime);
    if (prevOpen > prevClose && currentMinutes < prevClose) {
      return true;
    }
  }

  return false;
}
