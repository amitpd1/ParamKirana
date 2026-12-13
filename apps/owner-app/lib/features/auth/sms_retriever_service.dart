import 'dart:async';

import 'package:flutter/services.dart';

/// Interface for Android SMS Retriever API (zero `READ_SMS` permission).
abstract class SmsRetrieverService {
  /// Starts listening for an incoming ParamKirana OTP SMS and returns the
  /// extracted 6-digit code, or `null` if unavailable / cancelled / timed out.
  Future<String?> listenForOtpCode({
    Duration timeout = const Duration(minutes: 5),
  });

  /// Cancels any active listener.
  void cancel();
}

/// Extracts a 6-digit OTP code from an SMS Retriever message payload.
String? extractSixDigitOtp(String? message) {
  if (message == null || message.isEmpty) {
    return null;
  }
  final match = RegExp(r'\b(\d{6})\b').firstMatch(message);
  return match?.group(1);
}

/// MethodChannel bridge to Android Google Play Services SMS Retriever API.
/// Falls back cleanly to manual entry when the native channel is unavailable.
class AndroidSmsRetrieverService implements SmsRetrieverService {
  AndroidSmsRetrieverService({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel('com.paramkirana/sms_retriever');

  final MethodChannel _channel;
  bool _cancelled = false;

  @override
  Future<String?> listenForOtpCode({
    Duration timeout = const Duration(minutes: 5),
  }) async {
    _cancelled = false;
    try {
      final raw = await _channel
          .invokeMethod<String>('startSmsRetriever')
          .timeout(timeout);
      if (_cancelled) {
        return null;
      }
      return extractSixDigitOtp(raw);
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    } on TimeoutException {
      return null;
    }
  }

  @override
  void cancel() {
    _cancelled = true;
    unawaited(
      _channel.invokeMethod<void>('stopSmsRetriever').catchError((_) {}),
    );
  }
}

class NoopSmsRetrieverService implements SmsRetrieverService {
  @override
  Future<String?> listenForOtpCode({
    Duration timeout = const Duration(minutes: 5),
  }) async {
    return null;
  }

  @override
  void cancel() {}
}
