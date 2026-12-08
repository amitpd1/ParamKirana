/**
 * Formats an integer amount in paise as INR using Indian digit grouping (e.g. ₹1,25,000 or ₹28.50).
 */
export function formatInrFromPaise(paise: number): string {
  if (!Number.isFinite(paise)) {
    throw new RangeError('Amount in paise must be a finite number');
  }
  const isNegative = paise < 0;
  const absPaise = Math.round(Math.abs(paise));
  const rupees = absPaise / 100;
  const hasPaise = absPaise % 100 !== 0;

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  }).format(rupees);

  return `${isNegative ? '-' : ''}₹${formatted}`;
}

/**
 * Formats a UTC Date or ISO string into Asia/Kolkata display string.
 */
export function formatIstDateTime(utcInput: Date | string): string {
  const date = typeof utcInput === 'string' ? new Date(utcInput) : utcInput;
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date input');
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Masks an Indian phone number for safe logging: +919876543210 -> 98XXXX3210.
 * Never log full phone numbers.
 */
export function maskPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const localTen = digits.length >= 10 ? digits.slice(-10) : digits;
  if (localTen.length < 6) {
    return 'XXXXXX';
  }
  return `${localTen.slice(0, 2)}XXXX${localTen.slice(-4)}`;
}
