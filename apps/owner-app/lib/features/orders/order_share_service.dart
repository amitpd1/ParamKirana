import 'package:flutter/services.dart';

/// Platform share abstraction for sending the signed `/d/<token>` delivery link
/// to a helper via Android Share Sheet / WhatsApp, with clipboard fallback.
abstract class OrderShareService {
  /// Returns `true` if the native share sheet launched, or `false` if copied to clipboard instead.
  Future<bool> shareText({
    required String text,
    String? subject,
  });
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
}
