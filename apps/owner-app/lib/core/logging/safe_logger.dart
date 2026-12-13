import 'dart:convert';
import 'dart:developer' as developer;

import '../formatters/indian_formatters.dart';

typedef LogSink = void Function(String jsonLine, {required int level});

/// Pino-compatible structured JSON logger that strictly redacts sensitive
/// secrets and PII (tokens, OTPs, full phone numbers, customer addresses).
class SafeLogger {
  SafeLogger({
    this.name = 'paramkirana-owner',
    LogSink? sink,
    DateTime Function()? clock,
  })  : _sink = sink ?? _defaultSink,
        _clock = clock ?? (() => DateTime.now().toUtc());

  final String name;
  final LogSink _sink;
  final DateTime Function() _clock;

  static const Set<String> _redactedKeys = {
    'authorization',
    'accesstoken',
    'access_token',
    'refreshtoken',
    'refresh_token',
    'token',
    'fcmtoken',
    'fcm_token',
    'otp',
    'code',
    'password',
    'secret',
    'address',
    'addressline',
    'address_line',
    'deliveryaddress',
    'delivery_address',
    'addresssnapshotjson',
    'address_snapshot_json',
    'landmark',
  };

  static const Set<String> _phoneKeys = {
    'phone',
    'mobile',
    'phonenumber',
    'phone_number',
    'whatsappnumber',
    'whatsapp_number',
    'customerphone',
    'customer_phone',
  };

  static final RegExp _indianPhonePattern = RegExp(r'(?:\+?91[\s\-]?)?[6-9]\d{9}');
  static final RegExp _bearerPattern = RegExp(
    r'Bearer\s+[A-Za-z0-9\-._~+/]+=*',
    caseSensitive: false,
  );
  static final RegExp _otpPattern = RegExp(
    r'(?:otp|code)\s*[:=]\s*\d{6}',
    caseSensitive: false,
  );

  void debug(String msg, [Map<String, Object?> fields = const {}]) {
    _emit(20, msg, fields);
  }

  void info(String msg, [Map<String, Object?> fields = const {}]) {
    _emit(30, msg, fields);
  }

  void warn(String msg, [Map<String, Object?> fields = const {}]) {
    _emit(40, msg, fields);
  }

  void error(
    String msg, {
    Object? error,
    Map<String, Object?> fields = const {},
  }) {
    final merged = <String, Object?>{
      ...fields,
      if (error != null) 'err': sanitizeString(error.toString()),
    };
    _emit(50, msg, merged);
  }

  void _emit(int pinoLevel, String msg, Map<String, Object?> fields) {
    final payload = <String, Object?>{
      'level': pinoLevel,
      'time': _clock().millisecondsSinceEpoch,
      'name': name,
      'msg': sanitizeString(msg),
      ...sanitizeMap(fields),
    };
    _sink(jsonEncode(payload), level: _toDeveloperLevel(pinoLevel));
  }

  /// Recursively sanitizes maps/lists so sensitive fields are never logged.
  static Map<String, Object?> sanitizeMap(Map<String, Object?> input) {
    final result = <String, Object?>{};
    for (final entry in input.entries) {
      final normalizedKey = entry.key.toLowerCase();
      if (_redactedKeys.contains(normalizedKey)) {
        result[entry.key] = '[REDACTED]';
        continue;
      }
      if (_phoneKeys.contains(normalizedKey)) {
        final raw = entry.value?.toString() ?? '';
        result[entry.key] = raw.isEmpty ? '' : maskPhone(raw);
        continue;
      }
      result[entry.key] = _sanitizeValue(entry.value);
    }
    return result;
  }

  static Object? _sanitizeValue(Object? value) {
    if (value == null || value is num || value is bool) {
      return value;
    }
    if (value is String) {
      return sanitizeString(value);
    }
    if (value is Map) {
      final casted = <String, Object?>{};
      for (final entry in value.entries) {
        casted[entry.key.toString()] = entry.value;
      }
      return sanitizeMap(casted);
    }
    if (value is Iterable) {
      return value.map(_sanitizeValue).toList();
    }
    return sanitizeString(value.toString());
  }

  /// Strips bearer tokens, OTPs, and masks phone numbers embedded in strings.
  static String sanitizeString(String raw) {
    var sanitized = raw.replaceAll(_bearerPattern, 'Bearer [REDACTED]');
    sanitized = sanitized.replaceAll(_otpPattern, 'otp=[REDACTED]');
    sanitized = sanitized.replaceAllMapped(
      _indianPhonePattern,
      (match) => maskPhone(match.group(0) ?? ''),
    );
    return sanitized;
  }

  static int _toDeveloperLevel(int pinoLevel) {
    if (pinoLevel >= 50) return 1000;
    if (pinoLevel >= 40) return 900;
    if (pinoLevel >= 30) return 800;
    return 500;
  }

  static void _defaultSink(String jsonLine, {required int level}) {
    developer.log(jsonLine, name: 'paramkirana-owner', level: level);
  }
}
