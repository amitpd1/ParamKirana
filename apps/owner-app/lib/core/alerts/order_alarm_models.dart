import 'package:flutter/foundation.dart';

enum OemManufacturer {
  xiaomi,
  oppo,
  vivo,
  realme,
  samsung,
  oneplus,
  other,
}

OemManufacturer parseOemManufacturer(String? raw) {
  final normalized = (raw ?? '').trim().toLowerCase();
  if (normalized.contains('xiaomi') ||
      normalized.contains('redmi') ||
      normalized.contains('poco') ||
      normalized.contains('blackshark')) {
    return OemManufacturer.xiaomi;
  }
  if (normalized.contains('realme')) {
    return OemManufacturer.realme;
  }
  if (normalized.contains('oppo')) {
    return OemManufacturer.oppo;
  }
  if (normalized.contains('vivo') || normalized.contains('iqoo')) {
    return OemManufacturer.vivo;
  }
  if (normalized.contains('samsung')) {
    return OemManufacturer.samsung;
  }
  if (normalized.contains('oneplus')) {
    return OemManufacturer.oneplus;
  }
  return OemManufacturer.other;
}

extension OemManufacturerMeta on OemManufacturer {
  bool get hasDedicatedAutostartSettings => this != OemManufacturer.other;

  String get displayName => switch (this) {
        OemManufacturer.xiaomi => 'Xiaomi / Redmi / POCO',
        OemManufacturer.oppo => 'Oppo',
        OemManufacturer.vivo => 'Vivo / iQOO',
        OemManufacturer.realme => 'Realme',
        OemManufacturer.samsung => 'Samsung',
        OemManufacturer.oneplus => 'OnePlus',
        OemManufacturer.other => 'Android',
      };
}

@immutable
class OrderAlarmPayload {
  const OrderAlarmPayload({
    required this.orderId,
    required this.orderNumber,
    required this.totalPaise,
    required this.storeId,
    this.escalationStep = 0,
  });

  final String orderId;
  final String orderNumber;
  final int totalPaise;
  final String storeId;
  final int escalationStep;

  Map<String, Object> toMap() => {
        'orderId': orderId,
        'orderNumber': orderNumber,
        'totalPaise': totalPaise,
        'storeId': storeId,
        'escalationStep': escalationStep,
      };

  static OrderAlarmPayload? fromMap(Map<Object?, Object?>? raw) {
    if (raw == null) return null;
    final orderId = (raw['orderId'] as String?)?.trim() ?? '';
    final orderNumber = (raw['orderNumber'] as String?)?.trim() ?? '';
    final storeId = (raw['storeId'] as String?)?.trim() ?? '';
    final rawTotal = raw['totalPaise'];
    final totalPaise = rawTotal is int
        ? rawTotal
        : rawTotal is num
            ? rawTotal.toInt()
            : int.tryParse(rawTotal?.toString() ?? '') ?? -1;
    if (orderId.isEmpty ||
        orderNumber.isEmpty ||
        storeId.isEmpty ||
        totalPaise < 0) {
      return null;
    }
    final rawStep = raw['escalationStep'];
    final step = rawStep is int
        ? rawStep
        : rawStep is num
            ? rawStep.toInt()
            : int.tryParse(rawStep?.toString() ?? '') ?? 0;

    return OrderAlarmPayload(
      orderId: orderId,
      orderNumber: orderNumber,
      totalPaise: totalPaise,
      storeId: storeId,
      escalationStep: step < 0 ? 0 : step,
    );
  }
}

@immutable
class DevicePushRegistrationInfo {
  const DevicePushRegistrationInfo({
    this.fcmToken,
    this.ramMb,
    this.androidApiLevel,
    this.abi,
    this.manufacturer,
  });

  final String? fcmToken;
  final int? ramMb;
  final int? androidApiLevel;
  final String? abi;
  final String? manufacturer;

  factory DevicePushRegistrationInfo.fromMap(Map<Object?, Object?>? raw) {
    if (raw == null) {
      return const DevicePushRegistrationInfo();
    }
    final token = (raw['fcmToken'] as String?)?.trim();
    final abi = (raw['abi'] as String?)?.trim();
    final manufacturer = (raw['manufacturer'] as String?)?.trim();
    return DevicePushRegistrationInfo(
      fcmToken: (token != null && token.isNotEmpty) ? token : null,
      ramMb: (raw['ramMb'] as num?)?.toInt(),
      androidApiLevel: (raw['androidApiLevel'] as num?)?.toInt(),
      abi: (abi != null && abi.isNotEmpty) ? abi : null,
      manufacturer:
          (manufacturer != null && manufacturer.isNotEmpty) ? manufacturer : null,
    );
  }
}

@immutable
class OrderAlarmCancellation {
  const OrderAlarmCancellation({
    this.orderId,
    this.reason,
  });

  final String? orderId;
  final String? reason;
}

@immutable
class AlertHealthStatus {
  const AlertHealthStatus({
    required this.manufacturer,
    required this.oem,
    required this.isIgnoringBatteryOptimizations,
    required this.notificationsEnabled,
    required this.canUseFullScreenIntent,
    required this.androidApiLevel,
  });

  const AlertHealthStatus.healthyDefault()
      : manufacturer = 'Android',
        oem = OemManufacturer.other,
        isIgnoringBatteryOptimizations = true,
        notificationsEnabled = true,
        canUseFullScreenIntent = true,
        androidApiLevel = 34;

  final String manufacturer;
  final OemManufacturer oem;
  final bool isIgnoringBatteryOptimizations;
  final bool notificationsEnabled;
  final bool canUseFullScreenIntent;
  final int androidApiLevel;

  bool get isHealthy =>
      isIgnoringBatteryOptimizations &&
      notificationsEnabled &&
      canUseFullScreenIntent;

  factory AlertHealthStatus.fromMap(Map<Object?, Object?> raw) {
    final manufacturer = (raw['manufacturer'] as String?)?.trim();
    final oemKey = (raw['oemKey'] as String?)?.trim();
    final resolvedManufacturer =
        (manufacturer != null && manufacturer.isNotEmpty)
            ? manufacturer
            : 'Android';
    final oem = parseOemManufacturer(
      (oemKey != null && oemKey.isNotEmpty) ? oemKey : resolvedManufacturer,
    );

    return AlertHealthStatus(
      manufacturer: resolvedManufacturer,
      oem: oem,
      isIgnoringBatteryOptimizations:
          (raw['isIgnoringBatteryOptimizations'] as bool?) ?? false,
      notificationsEnabled: (raw['notificationsEnabled'] as bool?) ?? true,
      canUseFullScreenIntent: (raw['canUseFullScreenIntent'] as bool?) ?? true,
      androidApiLevel: (raw['androidApiLevel'] as num?)?.toInt() ?? 33,
    );
  }
}
