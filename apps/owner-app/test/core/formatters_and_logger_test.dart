import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/core/formatters/indian_formatters.dart';
import 'package:paramkirana_owner/core/logging/safe_logger.dart';
import 'package:paramkirana_owner/features/auth/sms_retriever_service.dart';

void main() {
  group('Indian formatters & validators', () {
    test('formats INR paise with Indian digit grouping', () {
      expect(formatInrFromPaise(0), '₹0');
      expect(formatInrFromPaise(2850), '₹28.50');
      expect(formatInrFromPaise(3000), '₹30');
      expect(formatInrFromPaise(12500000), '₹1,25,000');
      expect(formatInrFromPaise(-15050), '-₹150.50');
    });

    test('converts UTC timestamps to Asia/Kolkata (+05:30) IST date', () {
      // 20:00 UTC on Dec 12 is 01:30 IST on Dec 13.
      final utcLate = DateTime.utc(2026, 12, 12, 20, 0);
      expect(istDateYyyyMmDd(utcLate), '2026-12-13');
      expect(formatIstDateTime(utcLate), '13 Dec 2026, 01:30 AM IST');
    });

    test('masks and normalizes Indian phone numbers', () {
      expect(maskPhone('+919876543210'), '98XXXX3210');
      expect(maskPhone('9876543210'), '98XXXX3210');
      expect(maskPhone('123'), 'XXXXXX');

      expect(normalizeIndianPhone('9876543210'), '+919876543210');
      expect(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
      expect(normalizeIndianPhone('1234567890'), isNull);
    });

    test('validates pincodes, FSSAI, slugs, and discount math', () {
      expect(isValidIndianPincode('560001'), isTrue);
      expect(isValidIndianPincode('060001'), isFalse);
      expect(isValidFssaiNumber('11223344556677'), isTrue);
      expect(isValidFssaiNumber('12345'), isFalse);
      expect(slugifyStoreName("Ravi's Kirana Stores!"), 'ravis-kirana-stores');
      expect(computeDiscountedPricePaise(3000, 0), 3000);
      expect(computeDiscountedPricePaise(3000, 5), 2850);
    });

    test('extracts 6-digit OTP from SMS Retriever payload', () {
      expect(
        extractSixDigitOtp('<#> Your ParamKirana OTP is 482910. HashAbCdEf'),
        '482910',
      );
      expect(extractSixDigitOtp('No code here'), isNull);
    });
  });

  group('SafeLogger redaction', () {
    test('redacts tokens, OTPs, addresses, and masks phones in Pino JSON', () {
      final lines = <String>[];
      final logger = SafeLogger(
        sink: (line, {required level}) => lines.add(line),
        clock: () => DateTime.utc(2026, 12, 13, 6, 0),
      );

      logger.info(
        'Login for +919876543210 with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def otp=123456',
        {
          'phone': '+919876543210',
          'accessToken': 'secret-jwt-token',
          'refreshToken': 'secret-refresh-token',
          'otp': '123456',
          'addressLine': '42 MG Road, Bengaluru',
          'nested': {
            'authorization': 'Bearer top-secret',
            'customerPhone': '9988776655',
          },
        },
      );

      expect(lines, hasLength(1));
      final raw = lines.single;
      expect(raw, isNot(contains('9876543210')));
      expect(raw, isNot(contains('9988776655')));
      expect(raw, isNot(contains('secret-jwt-token')));
      expect(raw, isNot(contains('secret-refresh-token')));
      expect(raw, isNot(contains('123456')));
      expect(raw, isNot(contains('42 MG Road')));
      expect(raw, isNot(contains('eyJhbGciOiJIUzI1NiJ9')));

      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      expect(decoded['level'], 30);
      expect(decoded['phone'], '98XXXX3210');
      expect(decoded['accessToken'], '[REDACTED]');
      expect(decoded['refreshToken'], '[REDACTED]');
      expect(decoded['otp'], '[REDACTED]');
      expect(decoded['addressLine'], '[REDACTED]');
      final nested = decoded['nested'] as Map<String, dynamic>;
      expect(nested['authorization'], '[REDACTED]');
      expect(nested['customerPhone'], '99XXXX6655');
    });
  });
}
