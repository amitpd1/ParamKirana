import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_bridge.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_models.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel(MethodChannelOrderAlarmBridge.channelName);

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('parseOemManufacturer classifies major Indian Android brands', () {
    expect(parseOemManufacturer('Xiaomi'), OemManufacturer.xiaomi);
    expect(parseOemManufacturer('Redmi'), OemManufacturer.xiaomi);
    expect(parseOemManufacturer('POCO'), OemManufacturer.xiaomi);
    expect(parseOemManufacturer('OPPO'), OemManufacturer.oppo);
    expect(parseOemManufacturer('vivo'), OemManufacturer.vivo);
    expect(parseOemManufacturer('iQOO'), OemManufacturer.vivo);
    expect(parseOemManufacturer('realme'), OemManufacturer.realme);
    expect(parseOemManufacturer('samsung'), OemManufacturer.samsung);
    expect(parseOemManufacturer('OnePlus'), OemManufacturer.oneplus);
    expect(parseOemManufacturer('Google'), OemManufacturer.other);
    expect(parseOemManufacturer(null), OemManufacturer.other);
  });

  test('MethodChannelOrderAlarmBridge invokes alarm and OEM methods cleanly',
      () async {
    final recordedCalls = <MethodCall>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      recordedCalls.add(call);
      switch (call.method) {
        case 'startAlarm':
        case 'stopAlarm':
        case 'openOemAutostartSettings':
        case 'requestIgnoreBatteryOptimization':
        case 'openNotificationSettings':
        case 'openBatterySettings':
          return true;
        case 'isAlarmRinging':
          return true;
        case 'getActiveAlarmOrder':
          return <String, Object>{
            'orderId': 'ord-99',
            'orderNumber': 'PK-0099',
            'totalPaise': 34500,
            'storeId': 'store-1',
            'escalationStep': 1,
          };
        case 'checkBatteryOptimization':
          return <String, Object>{
            'manufacturer': 'Xiaomi',
            'oemKey': 'xiaomi',
            'isIgnoringBatteryOptimizations': false,
            'notificationsEnabled': true,
            'canUseFullScreenIntent': true,
            'androidApiLevel': 34,
          };
        default:
          return null;
      }
    });

    final bridge = MethodChannelOrderAlarmBridge();
    addTearDown(bridge.dispose);

    const payload = OrderAlarmPayload(
      orderId: 'ord-99',
      orderNumber: 'PK-0099',
      totalPaise: 34500,
      storeId: 'store-1',
      escalationStep: 1,
    );

    expect(await bridge.startAlarm(payload), isTrue);
    expect(await bridge.isAlarmRinging(), isTrue);

    final active = await bridge.getActiveAlarmOrder();
    expect(active?.orderId, 'ord-99');
    expect(active?.totalPaise, 34500);

    final health = await bridge.checkBatteryOptimization();
    expect(health.oem, OemManufacturer.xiaomi);
    expect(health.isIgnoringBatteryOptimizations, isFalse);
    expect(health.isHealthy, isFalse);

    expect(await bridge.openOemAutostartSettings(), isTrue);
    expect(await bridge.requestIgnoreBatteryOptimization(), isTrue);
    expect(await bridge.openNotificationSettings(), isTrue);
    expect(await bridge.openBatterySettings(), isTrue);
    expect(
      await bridge.stopAlarm(orderId: 'ord-99', reason: 'ACCEPTED'),
      isTrue,
    );

    expect(
      recordedCalls.map((c) => c.method).toList(),
      [
        'startAlarm',
        'isAlarmRinging',
        'getActiveAlarmOrder',
        'checkBatteryOptimization',
        'openOemAutostartSettings',
        'requestIgnoreBatteryOptimization',
        'openNotificationSettings',
        'openBatterySettings',
        'stopAlarm',
      ],
    );
  });

  test('MethodChannelOrderAlarmBridge streams native alarm and token events',
      () async {
    final bridge = MethodChannelOrderAlarmBridge();
    addTearDown(bridge.dispose);

    final receivedAlerts = <OrderAlarmPayload>[];
    final receivedCancellations = <OrderAlarmCancellation>[];
    final receivedTokens = <String>[];

    final sub1 = bridge.incomingOrderAlerts.listen(receivedAlerts.add);
    final sub2 = bridge.alarmCancelledEvents.listen(receivedCancellations.add);
    final sub3 = bridge.fcmTokenRefreshes.listen(receivedTokens.add);
    addTearDown(() async {
      await sub1.cancel();
      await sub2.cancel();
      await sub3.cancel();
    });

    final codec = const StandardMethodCodec();
    await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .handlePlatformMessage(
      MethodChannelOrderAlarmBridge.channelName,
      codec.encodeMethodCall(
        const MethodCall('onNewOrderAlert', <String, Object>{
          'orderId': 'ord-501',
          'orderNumber': 'PK-501',
          'totalPaise': 12500,
          'storeId': 'store-1',
          'escalationStep': 0,
        }),
      ),
      (_) {},
    );

    await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .handlePlatformMessage(
      MethodChannelOrderAlarmBridge.channelName,
      codec.encodeMethodCall(
        const MethodCall('onAlarmCancelled', <String, Object>{
          'orderId': 'ord-501',
          'reason': 'DECLINED_TIMEOUT',
        }),
      ),
      (_) {},
    );

    await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .handlePlatformMessage(
      MethodChannelOrderAlarmBridge.channelName,
      codec.encodeMethodCall(
        const MethodCall('onFcmTokenRefresh', <String, Object>{
          'token': 'fcm-token-xyz',
        }),
      ),
      (_) {},
    );

    await Future<void>.delayed(Duration.zero);

    expect(receivedAlerts, hasLength(1));
    expect(receivedAlerts.first.orderId, 'ord-501');
    expect(receivedCancellations, hasLength(1));
    expect(receivedCancellations.first.reason, 'DECLINED_TIMEOUT');
    expect(receivedTokens, ['fcm-token-xyz']);
  });

  test('gracefully falls back when native plugin is missing', () async {
    final bridge = MethodChannelOrderAlarmBridge();
    addTearDown(bridge.dispose);

    expect(await bridge.isAlarmRinging(), isFalse);
    expect(await bridge.getActiveAlarmOrder(), isNull);
    final health = await bridge.checkBatteryOptimization();
    expect(health.isHealthy, isTrue);
    final pushInfo = await bridge.getDevicePushRegistrationInfo();
    expect(pushInfo.fcmToken, isNull);
  });

  test('parses getDevicePushRegistrationInfo from native MethodChannel',
      () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'getDevicePushRegistrationInfo') {
        return <String, Object?>{
          'fcmToken': 'fcm-live-token-123456',
          'ramMb': 6144,
          'androidApiLevel': 34,
          'abi': 'arm64-v8a',
          'manufacturer': 'Samsung',
        };
      }
      return null;
    });

    final bridge = MethodChannelOrderAlarmBridge();
    addTearDown(bridge.dispose);

    final info = await bridge.getDevicePushRegistrationInfo();
    expect(info.fcmToken, 'fcm-live-token-123456');
    expect(info.ramMb, 6144);
    expect(info.androidApiLevel, 34);
    expect(info.abi, 'arm64-v8a');
    expect(info.manufacturer, 'Samsung');
  });
}
