import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../logging/safe_logger.dart';
import 'order_alarm_bridge.dart';
import 'order_alarm_models.dart';

@immutable
class AlertHealthState {
  const AlertHealthState({
    this.health = const AlertHealthStatus.healthyDefault(),
    this.isChecking = false,
    this.isAlarmRinging = false,
    this.activeAlarmOrder,
  });

  final AlertHealthStatus health;
  final bool isChecking;
  final bool isAlarmRinging;
  final OrderAlarmPayload? activeAlarmOrder;

  AlertHealthState copyWith({
    AlertHealthStatus? health,
    bool? isChecking,
    bool? isAlarmRinging,
    OrderAlarmPayload? activeAlarmOrder,
    bool clearActiveAlarmOrder = false,
  }) {
    return AlertHealthState(
      health: health ?? this.health,
      isChecking: isChecking ?? this.isChecking,
      isAlarmRinging: isAlarmRinging ?? this.isAlarmRinging,
      activeAlarmOrder: clearActiveAlarmOrder
          ? null
          : (activeAlarmOrder ?? this.activeAlarmOrder),
    );
  }
}

class AlertHealthController extends StateNotifier<AlertHealthState> {
  AlertHealthController({
    required OrderAlarmBridge bridge,
    required SafeLogger logger,
  })  : _bridge = bridge,
        _logger = logger,
        super(const AlertHealthState()) {
    _incomingSub = _bridge.incomingOrderAlerts.listen(_handleIncomingAlert);
    _cancelledSub = _bridge.alarmCancelledEvents.listen(_handleAlarmCancelled);
  }

  static const String testOrderId = 'test-shop-bell-alarm';

  final OrderAlarmBridge _bridge;
  final SafeLogger _logger;
  StreamSubscription<OrderAlarmPayload>? _incomingSub;
  StreamSubscription<OrderAlarmCancellation>? _cancelledSub;

  void _handleIncomingAlert(OrderAlarmPayload payload) {
    if (!mounted) return;
    _logger.info(
      'Received native order alarm alert',
      {
        'orderId': payload.orderId,
        'escalationStep': payload.escalationStep,
      },
    );
    state = state.copyWith(
      isAlarmRinging: true,
      activeAlarmOrder: payload,
    );
  }

  void _handleAlarmCancelled(OrderAlarmCancellation cancellation) {
    if (!mounted) return;
    final activeId = state.activeAlarmOrder?.orderId;
    if (cancellation.orderId != null &&
        activeId != null &&
        cancellation.orderId != activeId) {
      return;
    }
    state = state.copyWith(
      isAlarmRinging: false,
      clearActiveAlarmOrder: true,
    );
  }

  Future<void> refreshHealth() async {
    if (!mounted) return;
    state = state.copyWith(isChecking: true);
    try {
      final health = await _bridge.checkBatteryOptimization();
      final ringing = await _bridge.isAlarmRinging();
      final activeOrder = ringing ? await _bridge.getActiveAlarmOrder() : null;
      if (!mounted) return;
      state = state.copyWith(
        health: health,
        isChecking: false,
        isAlarmRinging: ringing,
        activeAlarmOrder: activeOrder,
        clearActiveAlarmOrder: !ringing,
      );
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(isChecking: false);
    }
  }

  Future<void> startTestAlarm() async {
    const testPayload = OrderAlarmPayload(
      orderId: testOrderId,
      orderNumber: 'TEST',
      totalPaise: 24500,
      storeId: 'local-test',
    );
    await _bridge.startAlarm(testPayload);
    if (!mounted) return;
    state = state.copyWith(
      isAlarmRinging: true,
      activeAlarmOrder: testPayload,
    );
  }

  Future<void> stopAlarm({String? orderId, String reason = 'OWNER_STOPPED'}) async {
    await _bridge.stopAlarm(orderId: orderId, reason: reason);
    if (!mounted) return;
    state = state.copyWith(
      isAlarmRinging: false,
      clearActiveAlarmOrder: true,
    );
  }

  Future<bool> openOemAutostartSettings() => _bridge.openOemAutostartSettings();

  Future<bool> requestIgnoreBatteryOptimization() =>
      _bridge.requestIgnoreBatteryOptimization();

  Future<bool> openBatterySettings() => _bridge.openBatterySettings();

  Future<bool> openNotificationSettings() => _bridge.openNotificationSettings();

  @override
  void dispose() {
    unawaited(_incomingSub?.cancel());
    unawaited(_cancelledSub?.cancel());
    super.dispose();
  }
}
