import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/alerts/oem_battery_guide_screen.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_models.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';

import '../test_fakes.dart';

void main() {
  testWidgets(
      'OEM Battery Guide shows Xiaomi autostart steps, actions, and test bell toggle',
      (tester) async {
    final bridge = FakeOrderAlarmBridge(
      healthStatus: const AlertHealthStatus(
        manufacturer: 'Xiaomi',
        oem: OemManufacturer.xiaomi,
        isIgnoringBatteryOptimizations: false,
        notificationsEnabled: true,
        canUseFullScreenIntent: true,
        androidApiLevel: 33,
      ),
    );
    addTearDown(bridge.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          orderAlarmBridgeProvider.overrideWithValue(bridge),
        ],
        child: const ParamKiranaOwnerApp(
          initialHomeOverride: OemBatteryGuideScreen(),
          autoBootstrap: false,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Keep Alerts Working'), findsOneWidget);
    expect(find.text('Turn off battery limits'), findsOneWidget);
    expect(find.text('Phone: Xiaomi / Redmi / POCO'), findsOneWidget);
    expect(find.textContaining('switch ON Autostart'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_open_autostart_button')),
      200,
    );
    await tester.tap(find.byKey(const Key('alerts_open_autostart_button')));
    await tester.pump();
    expect(bridge.openAutostartCalls, 1);

    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_allow_battery_button')),
      200,
    );
    await tester.tap(find.byKey(const Key('alerts_allow_battery_button')));
    await tester.pump();
    expect(bridge.requestIgnoreBatteryCalls, 1);

    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_open_notifications_button')),
      200,
    );
    await tester.tap(find.byKey(const Key('alerts_open_notifications_button')));
    await tester.pump();
    expect(bridge.openNotificationCalls, 1);

    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_test_bell_button')),
      200,
    );
    await tester.tap(find.byKey(const Key('alerts_test_bell_button')));
    await tester.pumpAndSettle();
    expect(bridge.startedAlarms, hasLength(1));
    expect(find.byKey(const Key('alerts_stop_test_bell_button')), findsOneWidget);

    await tester.tap(find.byKey(const Key('alerts_stop_test_bell_button')));
    await tester.pumpAndSettle();
    expect(bridge.stoppedOrderIds, hasLength(1));
    expect(find.byKey(const Key('alerts_test_bell_button')), findsOneWidget);
  });

  testWidgets('OEM Battery Guide adapts instructions for Samsung',
      (tester) async {
    final samsungBridge = FakeOrderAlarmBridge(
      healthStatus: const AlertHealthStatus(
        manufacturer: 'samsung',
        oem: OemManufacturer.samsung,
        isIgnoringBatteryOptimizations: true,
        notificationsEnabled: true,
        canUseFullScreenIntent: true,
        androidApiLevel: 34,
      ),
    );
    addTearDown(samsungBridge.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          orderAlarmBridgeProvider.overrideWithValue(samsungBridge),
        ],
        child: const ParamKiranaOwnerApp(
          initialHomeOverride: OemBatteryGuideScreen(),
          autoBootstrap: false,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Order Alerts Ready'), findsOneWidget);
    expect(find.text('Phone: Samsung'), findsOneWidget);
    expect(find.textContaining('Never sleeping apps'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_open_autostart_button')),
      200,
    );
    expect(find.byKey(const Key('alerts_open_autostart_button')), findsOneWidget);
  });

  testWidgets('OEM Battery Guide hides OEM Autostart button on stock Android',
      (tester) async {
    final genericBridge = FakeOrderAlarmBridge(
      healthStatus: const AlertHealthStatus(
        manufacturer: 'Google',
        oem: OemManufacturer.other,
        isIgnoringBatteryOptimizations: false,
        notificationsEnabled: true,
        canUseFullScreenIntent: true,
        androidApiLevel: 34,
      ),
    );
    addTearDown(genericBridge.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          orderAlarmBridgeProvider.overrideWithValue(genericBridge),
        ],
        child: const ParamKiranaOwnerApp(
          initialHomeOverride: OemBatteryGuideScreen(),
          autoBootstrap: false,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Phone: Android'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const Key('alerts_allow_battery_button')),
      200,
    );
    expect(find.byKey(const Key('alerts_open_autostart_button')), findsNothing);
    expect(find.byKey(const Key('alerts_allow_battery_button')), findsOneWidget);
  });

  testWidgets(
      'Home shell displays alert-health warning banner when battery limits active and opens guide on tap',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge(
      healthStatus: const AlertHealthStatus(
        manufacturer: 'vivo',
        oem: OemManufacturer.vivo,
        isIgnoringBatteryOptimizations: false,
        notificationsEnabled: true,
        canUseFullScreenIntent: true,
        androidApiLevel: 33,
      ),
    );
    final storage = InMemoryTokenStorage(
      initialSession: const AuthSession(
        accessToken: 'owner-jwt',
        refreshToken: 'owner-refresh-token-12345',
        deviceId: 'device-1',
        user: AuthUser(
          id: 'owner-1',
          role: 'OWNER',
          phoneMasked: '98XXXX3210',
          storeId: 'store-1',
        ),
      ),
    );

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(storage),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      final banner = find.byKey(const Key('home_alert_health_warning_banner'));
      expect(banner, findsOneWidget);

      await tester.tap(banner);
      await tester.pumpAndSettle();

      expect(find.text('Keep Alerts Working'), findsOneWidget);
      expect(find.text('Phone: Vivo / iQOO'), findsOneWidget);
      expect(
        find.textContaining('High background power consumption'),
        findsOneWidget,
      );
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });
}
