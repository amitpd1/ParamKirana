import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/auth_controller.dart';
import '../../features/auth/sms_retriever_service.dart';
import '../../features/items/items_controller.dart';
import '../../features/onboarding/onboarding_controller.dart';
import '../../features/onboarding/onboarding_services.dart';
import '../../features/orders/order_share_service.dart';
import '../../features/orders/orders_controller.dart';
import '../alerts/alert_health_controller.dart';
import '../alerts/order_alarm_bridge.dart';
import '../auth/token_storage.dart';
import '../db/database_connection.dart';
import '../db/owner_database.dart';
import '../feature_flags.dart';
import '../logging/safe_logger.dart';
import '../network/owner_api_client.dart';
import '../sync/connectivity_monitor.dart';
import '../sync/offline_sync_engine.dart';

final safeLoggerProvider = Provider<SafeLogger>((ref) => SafeLogger());

final sessionExpiredStreamProvider = Provider<StreamController<void>>((ref) {
  final controller = StreamController<void>.broadcast();
  ref.onDispose(controller.close);
  return controller;
});

final tokenStorageProvider = Provider<TokenStorage>(
  (ref) => SecureTokenStorage(),
);

final ownerDatabaseProvider = Provider<OwnerDatabase>((ref) {
  final db = OwnerDatabase(openOwnerDatabaseConnection());
  ref.onDispose(db.close);
  return db;
});

final connectivityMonitorProvider = Provider<ConnectivityMonitor>(
  (ref) => ConnectivityPlusMonitor(),
);

final ownerApiProvider = Provider<OwnerApiGateway>((ref) {
  final expiryStream = ref.watch(sessionExpiredStreamProvider);
  return OwnerApiClient(
    tokenStorage: ref.watch(tokenStorageProvider),
    logger: ref.watch(safeLoggerProvider),
    onSessionExpired: () {
      if (!expiryStream.isClosed) {
        expiryStream.add(null);
      }
    },
  );
});

final offlineSyncEngineProvider = Provider<OfflineSyncEngine>((ref) {
  final engine = OfflineSyncEngine(
    database: ref.watch(ownerDatabaseProvider),
    api: ref.watch(ownerApiProvider),
    connectivity: ref.watch(connectivityMonitorProvider),
    logger: ref.watch(safeLoggerProvider),
  );
  ref.onDispose(engine.stopAutoSync);
  return engine;
});

final smsRetrieverProvider = Provider<SmsRetrieverService>(
  (ref) => AndroidSmsRetrieverService(),
);

final shopPhotoPickerProvider = Provider<ShopPhotoPicker>(
  (ref) => ImagePickerShopPhotoPicker(),
);

final locationCaptureProvider = Provider<LocationCaptureService>(
  (ref) => GeolocatorLocationCaptureService(),
);

final orderAlarmBridgeProvider = Provider<OrderAlarmBridge>((ref) {
  final bridge = MethodChannelOrderAlarmBridge();
  ref.onDispose(bridge.dispose);
  return bridge;
});

final alertHealthControllerProvider =
    StateNotifierProvider<AlertHealthController, AlertHealthState>(
  (ref) => AlertHealthController(
    bridge: ref.watch(orderAlarmBridgeProvider),
    logger: ref.watch(safeLoggerProvider),
  ),
);

final orderShareServiceProvider = Provider<OrderShareService>(
  (ref) => AndroidOrderShareService(),
);

final ordersControllerProvider =
    StateNotifierProvider<OrdersController, OrdersState>(
  (ref) {
    final storeId = ref.watch(
      authControllerProvider.select(
        (s) => s.storeOverview?.store.id ?? s.session?.user.storeId,
      ),
    );
    return OrdersController(
      api: ref.watch(ownerApiProvider),
      database: ref.watch(ownerDatabaseProvider),
      alarmBridge: ref.watch(orderAlarmBridgeProvider),
      logger: ref.watch(safeLoggerProvider),
      storeId: storeId,
      pollInterval: const Duration(seconds: 4),
    );
  },
);

final itemsControllerProvider =
    StateNotifierProvider<ItemsController, ItemsState>(
  (ref) {
    final storeId = ref.watch(
      authControllerProvider.select(
        (s) => s.storeOverview?.store.id ?? s.session?.user.storeId,
      ),
    );
    return ItemsController(
      api: ref.watch(ownerApiProvider),
      database: ref.watch(ownerDatabaseProvider),
      syncEngine: ref.watch(offlineSyncEngineProvider),
      logger: ref.watch(safeLoggerProvider),
      storeId: storeId,
    );
  },
);

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>(
  (ref) {
    final controller = AuthController(
      api: ref.watch(ownerApiProvider),
      tokenStorage: ref.watch(tokenStorageProvider),
      database: ref.watch(ownerDatabaseProvider),
      syncEngine: ref.watch(offlineSyncEngineProvider),
      alarmBridge: ref.watch(orderAlarmBridgeProvider),
      logger: ref.watch(safeLoggerProvider),
    );
    final expirySub = ref
        .watch(sessionExpiredStreamProvider)
        .stream
        .listen((_) => controller.handleSessionExpired());
    ref.onDispose(expirySub.cancel);
    return controller;
  },
);

final onboardingControllerProvider =
    StateNotifierProvider.autoDispose<OnboardingController, OnboardingState>(
  (ref) => OnboardingController(
    api: ref.watch(ownerApiProvider),
    photoPicker: ref.watch(shopPhotoPickerProvider),
    locationService: ref.watch(locationCaptureProvider),
    logger: ref.watch(safeLoggerProvider),
  ),
);

/// Effective feature flags for the active store. Defaults to AI assistant OFF in MVP.
final featureFlagsProvider = Provider<OwnerFeatureFlags>(
  (ref) => ref.watch(authControllerProvider.select((s) => s.effectiveFlags)),
);
