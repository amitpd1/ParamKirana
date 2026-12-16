import 'dart:async';

import 'package:flutter/services.dart';

import 'order_alarm_models.dart';

/// Platform bridge for `com.paramkirana/order_alarm` native Kotlin alarm & OEM settings.
abstract class OrderAlarmBridge {
  Stream<OrderAlarmPayload> get incomingOrderAlerts;
  Stream<OrderAlarmCancellation> get alarmCancelledEvents;
  Stream<String> get fcmTokenRefreshes;

  Future<bool> startAlarm(OrderAlarmPayload payload);
  Future<bool> stopAlarm({String? orderId, String? reason});
  Future<bool> isAlarmRinging();
  Future<OrderAlarmPayload?> getActiveAlarmOrder();
  Future<AlertHealthStatus> checkBatteryOptimization();
  Future<bool> requestIgnoreBatteryOptimization();
  Future<bool> openOemAutostartSettings();
  Future<bool> openNotificationSettings();
  Future<bool> openBatterySettings();
  Future<DevicePushRegistrationInfo> getDevicePushRegistrationInfo();
  void dispose();
}

class MethodChannelOrderAlarmBridge implements OrderAlarmBridge {
  MethodChannelOrderAlarmBridge({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel(channelName) {
    _channel.setMethodCallHandler(_handleNativeCall);
  }

  static const String channelName = 'com.paramkirana/order_alarm';

  final MethodChannel _channel;
  final StreamController<OrderAlarmPayload> _incomingController =
      StreamController<OrderAlarmPayload>.broadcast();
  final StreamController<OrderAlarmCancellation> _cancelledController =
      StreamController<OrderAlarmCancellation>.broadcast();
  final StreamController<String> _fcmTokenController =
      StreamController<String>.broadcast();

  @override
  Stream<OrderAlarmPayload> get incomingOrderAlerts =>
      _incomingController.stream;

  @override
  Stream<OrderAlarmCancellation> get alarmCancelledEvents =>
      _cancelledController.stream;

  @override
  Stream<String> get fcmTokenRefreshes => _fcmTokenController.stream;

  Future<dynamic> _handleNativeCall(MethodCall call) async {
    switch (call.method) {
      case 'onNewOrderAlert':
        final args = call.arguments as Map<Object?, Object?>?;
        final payload = OrderAlarmPayload.fromMap(args);
        if (payload != null && !_incomingController.isClosed) {
          _incomingController.add(payload);
        }
        return null;
      case 'onAlarmCancelled':
        final args = call.arguments as Map<Object?, Object?>?;
        if (!_cancelledController.isClosed) {
          _cancelledController.add(
            OrderAlarmCancellation(
              orderId: (args?['orderId'] as String?)?.trim(),
              reason: (args?['reason'] as String?)?.trim(),
            ),
          );
        }
        return null;
      case 'onFcmTokenRefresh':
        final args = call.arguments as Map<Object?, Object?>?;
        final token = (args?['token'] as String?)?.trim() ?? '';
        if (token.isNotEmpty && !_fcmTokenController.isClosed) {
          _fcmTokenController.add(token);
        }
        return null;
      default:
        return null;
    }
  }

  @override
  Future<bool> startAlarm(OrderAlarmPayload payload) async {
    return _invokeBool('startAlarm', payload.toMap());
  }

  @override
  Future<bool> stopAlarm({String? orderId, String? reason}) async {
    final args = <String, Object>{};
    if (orderId != null && orderId.isNotEmpty) {
      args['orderId'] = orderId;
    }
    if (reason != null && reason.isNotEmpty) {
      args['reason'] = reason;
    }
    return _invokeBool('stopAlarm', args);
  }

  @override
  Future<bool> isAlarmRinging() async {
    return _invokeBool('isAlarmRinging');
  }

  @override
  Future<OrderAlarmPayload?> getActiveAlarmOrder() async {
    try {
      final raw =
          await _channel.invokeMethod<Map<Object?, Object?>>('getActiveAlarmOrder');
      return OrderAlarmPayload.fromMap(raw);
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    }
  }

  @override
  Future<AlertHealthStatus> checkBatteryOptimization() async {
    try {
      final raw = await _channel
          .invokeMethod<Map<Object?, Object?>>('checkBatteryOptimization');
      if (raw == null) {
        return const AlertHealthStatus.healthyDefault();
      }
      return AlertHealthStatus.fromMap(raw);
    } on MissingPluginException {
      return const AlertHealthStatus.healthyDefault();
    } on PlatformException {
      return const AlertHealthStatus.healthyDefault();
    }
  }

  @override
  Future<bool> requestIgnoreBatteryOptimization() async {
    return _invokeBool('requestIgnoreBatteryOptimization');
  }

  @override
  Future<bool> openOemAutostartSettings() async {
    return _invokeBool('openOemAutostartSettings');
  }

  @override
  Future<bool> openNotificationSettings() async {
    return _invokeBool('openNotificationSettings');
  }

  @override
  Future<bool> openBatterySettings() async {
    return _invokeBool('openBatterySettings');
  }

  @override
  Future<DevicePushRegistrationInfo> getDevicePushRegistrationInfo() async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>>(
        'getDevicePushRegistrationInfo',
      );
      return DevicePushRegistrationInfo.fromMap(raw);
    } on MissingPluginException {
      return const DevicePushRegistrationInfo();
    } on PlatformException {
      return const DevicePushRegistrationInfo();
    }
  }

  Future<bool> _invokeBool(String method, [Object? arguments]) async {
    try {
      final result = await _channel.invokeMethod<bool>(method, arguments);
      return result ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  @override
  void dispose() {
    _channel.setMethodCallHandler(null);
    unawaited(_incomingController.close());
    unawaited(_cancelledController.close());
    unawaited(_fcmTokenController.close());
  }
}
