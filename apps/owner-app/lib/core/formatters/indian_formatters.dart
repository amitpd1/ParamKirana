import 'package:intl/intl.dart';

/// Formats an integer amount in paise as INR using Indian digit grouping
/// (e.g. ₹1,25,000 or ₹28.50).
String formatInrFromPaise(int paise) {
  final isNegative = paise < 0;
  final absPaise = paise.abs();
  final rupees = absPaise / 100.0;
  final hasPaise = absPaise % 100 != 0;

  final formatter = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '',
    decimalDigits: hasPaise ? 2 : 0,
  );
  final formatted = formatter.format(rupees).trim();
  return '${isNegative ? '-' : ''}₹$formatted';
}

/// Converts a UTC [DateTime] to Asia/Kolkata (+05:30) wall-clock fields.
DateTime toIstWallClock(DateTime utcDateTime) {
  final utc = utcDateTime.isUtc ? utcDateTime : utcDateTime.toUtc();
  return utc.add(const Duration(hours: 5, minutes: 30));
}

/// Formats a UTC timestamp for display in Asia/Kolkata (IST).
String formatIstDateTime(DateTime utcDateTime) {
  final ist = toIstWallClock(utcDateTime);
  final formatted = DateFormat('dd MMM yyyy, hh:mm a', 'en_US').format(ist);
  return '$formatted IST';
}

/// Returns today's calendar date in Asia/Kolkata as `YYYY-MM-DD`.
String istDateYyyyMmDd([DateTime? utcNow]) {
  final ist = toIstWallClock(utcNow ?? DateTime.now().toUtc());
  final year = ist.year.toString().padLeft(4, '0');
  final month = ist.month.toString().padLeft(2, '0');
  final day = ist.day.toString().padLeft(2, '0');
  return '$year-$month-$day';
}

/// Masks an Indian mobile number for safe logging: `+919876543210` -> `98XXXX3210`.
String maskPhone(String rawPhone) {
  final digits = rawPhone.replaceAll(RegExp(r'\D'), '');
  final localTen = digits.length >= 10
      ? digits.substring(digits.length - 10)
      : digits;
  if (localTen.length < 6) {
    return 'XXXXXX';
  }
  return '${localTen.substring(0, 2)}XXXX${localTen.substring(localTen.length - 4)}';
}

/// Normalizes a 10-digit Indian mobile number to E.164 (`+91XXXXXXXXXX`).
/// Returns null if invalid.
String? normalizeIndianPhone(String input) {
  final cleaned = input.replaceAll(RegExp(r'[\s\-]'), '').trim();
  final match = RegExp(r'^(\+91)?([6-9]\d{9})$').firstMatch(cleaned);
  if (match == null) {
    return null;
  }
  return '+91${match.group(2)}';
}

/// Validates a 6-digit Indian pincode.
bool isValidIndianPincode(String input) {
  return RegExp(r'^[1-9]\d{5}$').hasMatch(input.trim());
}

/// Validates a 14-digit FSSAI registration/licence number.
bool isValidFssaiNumber(String input) {
  return RegExp(r'^\d{14}$').hasMatch(input.trim());
}

/// Generates a URL slug preview matching `apps/api/src/modules/stores/slug.util.ts`.
String slugifyStoreName(String name) {
  const maxBaseSlugLength = 48;
  var normalized = name
      .replaceAll(RegExp("['’`]"), '')
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  if (normalized.length > maxBaseSlugLength) {
    normalized = normalized.substring(0, maxBaseSlugLength);
  }
  normalized = normalized.replaceAll(RegExp(r'-+$'), '');
  return normalized.isNotEmpty ? normalized : 'store';
}

/// Computes a discounted price in paise matching `catalog-pricing.util.ts`.
int computeDiscountedPricePaise(int mrpPaise, int discountPercent) {
  if (mrpPaise <= 0) {
    throw ArgumentError.value(mrpPaise, 'mrpPaise', 'Must be positive');
  }
  final clamped = discountPercent.clamp(0, 50);
  final raw = (mrpPaise * (1 - clamped / 100)).round();
  return raw > 0 ? raw : 1;
}
