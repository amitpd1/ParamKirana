import 'package:flutter/services.dart';

/// Platform share & dialer abstraction for delivery helper links (`/d/<token>`),
/// WhatsApp store invites, printable QR posters, and 1-tap support calls.
abstract class OrderShareService {
  /// Returns `true` if the native share sheet launched, or `false` if copied to clipboard instead.
  Future<bool> shareText({
    required String text,
    String? subject,
  });

  /// Shares text directly to WhatsApp if available, falling back to share sheet / clipboard.
  Future<bool> shareWhatsAppText({
    required String text,
    String? subject,
  });

  /// Shares a generated PNG poster (`bytes`) via native share sheet; returns `true` if launched.
  Future<bool> sharePngPoster({
    required Uint8List pngBytes,
    required String fileName,
    String? caption,
  });

  /// Opens the phone dialer for [phoneNumber] (`tel:` intent); returns `true` if launched.
  Future<bool> dialPhoneNumber(String phoneNumber);
}

class AndroidOrderShareService implements OrderShareService {
  AndroidOrderShareService({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel(channelName);

  static const String channelName = 'com.paramkirana/share';

  final MethodChannel _channel;

  @override
  Future<bool> shareText({
    required String text,
    String? subject,
  }) async {
    try {
      final launched = await _channel.invokeMethod<bool>('shareText', {
        'text': text,
        if (subject != null && subject.isNotEmpty) 'subject': subject,
      });
      if (launched == true) {
        return true;
      }
    } on MissingPluginException {
      // Fallback to clipboard below.
    } on PlatformException {
      // Fallback to clipboard below.
    }

    await Clipboard.setData(ClipboardData(text: text));
    return false;
  }

  @override
  Future<bool> shareWhatsAppText({
    required String text,
    String? subject,
  }) async {
    try {
      final launched = await _channel.invokeMethod<bool>('shareWhatsApp', {
        'text': text,
        if (subject != null && subject.isNotEmpty) 'subject': subject,
      });
      if (launched == true) {
        return true;
      }
    } on MissingPluginException {
      // Fallback to generic share / clipboard below.
    } on PlatformException {
      // Fallback to generic share / clipboard below.
    }
    return shareText(text: text, subject: subject);
  }

  @override
  Future<bool> sharePngPoster({
    required Uint8List pngBytes,
    required String fileName,
    String? caption,
  }) async {
    try {
      final launched = await _channel.invokeMethod<bool>('sharePngPoster', {
        'bytes': pngBytes,
        'fileName': fileName,
        if (caption != null && caption.isNotEmpty) 'caption': caption,
      });
      if (launched == true) {
        return true;
      }
    } on MissingPluginException {
      // No native share plugin on web/desktop tests.
    } on PlatformException {
      // Handled gracefully by caller.
    }
    return false;
  }

  @override
  Future<bool> dialPhoneNumber(String phoneNumber) async {
    try {
      final launched = await _channel.invokeMethod<bool>('dialPhone', {
        'phone': phoneNumber,
      });
      if (launched == true) {
        return true;
      }
    } on MissingPluginException {
      // Fallback to copying support number.
    } on PlatformException {
      // Fallback to copying support number.
    }
    await Clipboard.setData(ClipboardData(text: phoneNumber));
    return false;
  }
}
