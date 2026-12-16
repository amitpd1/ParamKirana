import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/logging/safe_logger.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';
import 'package:paramkirana_owner/features/more/edit_shop_profile_screen.dart';
import 'package:paramkirana_owner/features/more/more_tab_view.dart';
import 'package:paramkirana_owner/features/share/qr_matrix_encoder.dart';
import 'package:paramkirana_owner/features/share/qr_poster_generator.dart';

import '../test_fakes.dart';

InMemoryTokenStorage _authenticatedStorage() {
  return InMemoryTokenStorage(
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
}

void main() {
  testWidgets(
      'Items tab supports instant Drift search, offline stock toggle, keypad price edit with MRP warning, loose weights, and restricted custom-item block',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway(
      masterCatalog: sampleMasterCatalog(),
      storeItemPages: [
        CatalogDeltaPage(
          items: [
            sampleStoreProduct(
              id: 'sp-salt',
              nameEn: 'Tata Salt 1 kg',
              pricePaise: 2800,
              mrpPaise: 3000,
              inStock: true,
            ),
            StoreProductDto(
              id: 'sp-dal',
              storeId: 'store-1',
              categoryId: 'cat-staples',
              categoryNameEn: 'Staples',
              nameEn: 'Toor Dal (Loose)',
              pricePaise: 16000,
              mrpPaise: 18000,
              unitType: 'LOOSE_WEIGHT',
              weightStepsGrams: const [250, 500, 1000],
              inStock: true,
              isFeatured: false,
              reviewStatus: 'APPROVED',
              updatedAt: DateTime.utc(2026, 12, 14, 4, 0),
            ),
          ],
          serverTime: DateTime.utc(2026, 12, 14, 5, 0),
        ),
      ],
    );
    final alarmBridge = FakeOrderAlarmBridge();

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(_authenticatedStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Switch to Items tab
      await tester.tap(find.text('Items'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('item_card_sp-salt')), findsOneWidget);
      expect(find.byKey(const Key('item_card_sp-dal')), findsOneWidget);

      // Instant local Drift search filters down to Toor Dal
      await tester.enterText(
        find.byKey(const Key('items_search_input')),
        'toor',
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('item_card_sp-dal')), findsOneWidget);
      expect(find.byKey(const Key('item_card_sp-salt')), findsNothing);

      // Edit loose item weight steps (add 2 kg)
      await tester.tap(find.byKey(const Key('item_weights_button_sp-dal')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('weight_step_chip_2000')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('weight_steps_save_button')));
      await tester.pumpAndSettle();
      expect(find.textContaining('2 kg'), findsOneWidget);

      // Clear search to view Tata Salt
      await tester.enterText(find.byKey(const Key('items_search_input')), '');
      await tester.pumpAndSettle();

      // Offline Stock On/Off toggle updates UI immediately & queues pending mutation
      await tester.tap(find.byKey(const Key('item_stock_switch_sp-salt')));
      await tester.pumpAndSettle();
      expect(find.text('Out of Stock'), findsOneWidget);
      expect(find.byKey(const Key('items_pending_sync_banner')), findsOneWidget);

      // Custom number keypad price edit: enter ₹35 (> ₹30 MRP -> shows MRP warning!)
      await tester.tap(find.byKey(const Key('item_price_button_sp-salt')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('price_keypad_mrp_badge')), findsOneWidget);

      await tester.tap(find.byKey(const Key('price_keypad_clear')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('price_keypad_key_3')));
      await tester.tap(find.byKey(const Key('price_keypad_key_5')));
      await tester.pump();

      expect(find.byKey(const Key('price_keypad_mrp_warning')), findsOneWidget);

      await tester.tap(find.byKey(const Key('price_keypad_save')));
      await tester.pumpAndSettle();

      expect(find.text('₹35'), findsOneWidget);
      final pending = await db.listPendingMutations('store-1');
      expect(pending.length, greaterThanOrEqualTo(3));

      // Add Custom Item: server blocks restricted tobacco item cleanly
      await tester.tap(find.byKey(const Key('items_add_custom_button')));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const Key('custom_item_name_input')),
        'Gold Flake Kings',
      );
      await tester.enterText(
        find.byKey(const Key('custom_item_price_input')),
        '180',
      );
      await tester.ensureVisible(
        find.byKey(const Key('custom_item_save_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('custom_item_save_button')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('custom_item_error_banner')), findsOneWidget);
      expect(find.textContaining('restricted'), findsOneWidget);

      // Now enter a valid custom item -> succeeds
      await tester.enterText(
        find.byKey(const Key('custom_item_name_input')),
        'Homemade Ghee 500 ml',
      );
      await tester.enterText(
        find.byKey(const Key('custom_item_price_input')),
        '320',
      );
      await tester.ensureVisible(
        find.byKey(const Key('custom_item_save_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('custom_item_save_button')));
      await tester.pumpAndSettle();

      expect(find.text('Homemade Ghee 500 ml'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Share tab displays Daily Summary, WhatsApp store link share, and generates valid PNG QR poster on-device',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway()
      ..dailySummaryOverride = const TodayStoreSummary(
        dateIst: '2026-12-14',
        totalOrders: 9,
        acceptedOrders: 8,
        deliveredOrders: 7,
        grossSalesPaise: 245000,
        pendingPaymentCount: 2,
      );
    final alarmBridge = FakeOrderAlarmBridge();
    final shareService = FakeOrderShareService();

    // Unit check: QR matrix encoder produces valid ISO Version 3+ matrix
    final matrix =
        QrMatrixEncoder.encode('https://paramkirana.in/ravi-kirana-stores');
    expect(matrix.size, greaterThanOrEqualTo(29));
    // Top-left finder pattern center (3,3) is dark
    expect(matrix.isDark(3, 3), isTrue);

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(_authenticatedStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
            orderShareServiceProvider.overrideWithValue(shareService),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Share'));
      await tester.pumpAndSettle();

      // Daily summary values visible
      expect(find.byKey(const Key('share_daily_summary_card')), findsOneWidget);
      expect(find.text('₹2,450'), findsOneWidget);
      expect(find.text('paramkirana.in/ravi-kirana-stores'), findsWidgets);

      // Share on WhatsApp sends ready-made invite copy
      await tester.scrollUntilVisible(
        find.byKey(const Key('share_whatsapp_button')),
        200,
      );
      await tester.ensureVisible(
        find.byKey(const Key('share_whatsapp_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('share_whatsapp_button')));
      await tester.pumpAndSettle();

      expect(shareService.whatsAppMessages, hasLength(1));
      expect(
        shareService.whatsAppMessages.single.text,
        contains('https://paramkirana.in/ravi-kirana-stores'),
      );

      // Generate & share QR Poster PNG on-device
      await tester.scrollUntilVisible(
        find.byKey(const Key('share_generate_qr_poster_button')),
        200,
      );
      await tester.ensureVisible(
        find.byKey(const Key('share_generate_qr_poster_button')),
      );
      await tester.pumpAndSettle();

      // Use runAsync because dart:ui Image.toByteData encodes PNG asynchronously
      final pngBytes = await tester.runAsync(
        () => QrPosterGenerator.generatePosterPng(
          storeName: 'Ravi Kirana Stores',
          storeUrl: 'https://paramkirana.in/ravi-kirana-stores',
          scanCaption: 'Scan to Order Online — No App Needed',
        ),
      );
      expect(pngBytes, isNotNull);
      expect(pngBytes!.length, greaterThan(1000));
      // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
      expect(
        pngBytes.sublist(0, 8),
        equals([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
      );
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'More tab edits shop profile/UPI/FSSAI, calls support, and provides DPDP privacy controls',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final tokenStorage = _authenticatedStorage();
    final alarmBridge = FakeOrderAlarmBridge();
    final shareService = FakeOrderShareService();
    final capturedLogs = <String>[];
    String? copiedClipboardText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        final args = call.arguments as Map<Object?, Object?>?;
        copiedClipboardText = args?['text'] as String?;
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(tokenStorage),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
            orderShareServiceProvider.overrideWithValue(shareService),
            safeLoggerProvider.overrideWithValue(
              SafeLogger(
                sink: (line, {required level}) => capturedLogs.add(line),
              ),
            ),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('More'));
      await tester.pumpAndSettle();

      // Edit Shop Profile (update UPI & FSSAI)
      await tester.tap(find.byKey(const Key('more_edit_shop_tile')));
      await tester.pumpAndSettle();

      final editShopScrollable = find
          .descendant(
            of: find.byType(EditShopProfileScreen),
            matching: find.byType(Scrollable),
          )
          .first;

      await tester.scrollUntilVisible(
        find.byKey(const Key('edit_shop_upi_input')),
        200,
        scrollable: editShopScrollable,
      );
      await tester.enterText(
        find.byKey(const Key('edit_shop_upi_input')),
        'ravikirana@ybl',
      );
      await tester.scrollUntilVisible(
        find.byKey(const Key('edit_shop_fssai_input')),
        200,
        scrollable: editShopScrollable,
      );
      await tester.enterText(
        find.byKey(const Key('edit_shop_fssai_input')),
        '11223344556677',
      );
      await tester.scrollUntilVisible(
        find.byKey(const Key('edit_shop_save_button')),
        200,
        scrollable: editShopScrollable,
      );
      await tester.ensureVisible(
        find.byKey(const Key('edit_shop_save_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('edit_shop_save_button')));
      await tester.pumpAndSettle();

      expect(api.storePatches, isNotEmpty);
      expect(api.storePatches.last['upiId'], 'ravikirana@ybl');
      expect(api.storePatches.last['fssaiNumber'], '11223344556677');

      // 1-tap Call Support dials support hotline
      final moreScrollable = find
          .descendant(
            of: find.byType(MoreTabView),
            matching: find.byType(Scrollable),
          )
          .first;
      await tester.scrollUntilVisible(
        find.byKey(const Key('more_call_support_tile')),
        200,
        scrollable: moreScrollable,
      );
      await tester.ensureVisible(
        find.byKey(const Key('more_call_support_tile')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('more_call_support_tile')));
      await tester.pumpAndSettle();
      expect(shareService.dialedPhones, hasLength(1));

      // Verify FCM push token was registered on bootstrap and updates on token refresh
      expect(api.registeredDeviceTokens, isNotEmpty);
      expect(
        api.registeredDeviceTokens.first['fcmToken'],
        'fcm-test-device-token-123456',
      );
      expect(api.registeredDeviceTokens.first['ramMb'], 4096);
      alarmBridge.emitFcmTokenRefresh('fcm-rotated-token-987654');
      await tester.pumpAndSettle();
      expect(
        api.registeredDeviceTokens.last['fcmToken'],
        'fcm-rotated-token-987654',
      );

      // DPDP Data & Privacy controls call real backend export & deletion endpoints
      await tester.scrollUntilVisible(
        find.byKey(const Key('more_privacy_tile')),
        200,
        scrollable: moreScrollable,
      );
      await tester.ensureVisible(find.byKey(const Key('more_privacy_tile')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('more_privacy_tile')));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('dpdp_export_button')));
      await tester.pumpAndSettle();
      expect(api.dataExportCalls, 1);
      expect(copiedClipboardText, contains('98XXXX3210'));

      // Let export SnackBar clear before tapping the delete button below it
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();

      await tester.ensureVisible(
        find.byKey(const Key('dpdp_delete_account_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('dpdp_delete_account_button')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('dpdp_delete_confirm_button')));
      await tester.pumpAndSettle();
      // Flush async deletion chain (API -> stopAutoSync -> clearSession -> Drift wipe -> pop)
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pumpAndSettle();
      expect(api.deleteAccountCalls, 1);
      expect(
        capturedLogs.where((l) => l.contains('deletion failed')),
        isEmpty,
        reason: 'Logs: $capturedLogs',
      );
      expect(await tokenStorage.readSession(), isNull);
      // Session cleared & returned to AuthScreen
      expect(find.byKey(const Key('auth_phone_input')), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Adding a master catalog item persists real server UUID (not sp- prefix) so subsequent edits target the valid server ID',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final masterCatalog = sampleMasterCatalog();
    final targetMaster = masterCatalog.first;
    final api = FakeOwnerApiGateway(
      masterCatalog: masterCatalog,
      storeItemPages: [
        CatalogDeltaPage(
          items: const [],
          serverTime: DateTime.utc(2026, 12, 14, 5, 0),
        ),
      ],
    );
    final alarmBridge = FakeOrderAlarmBridge();

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(_authenticatedStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Items'));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('items_add_from_catalog_button')));
      await tester.pumpAndSettle();

      await tester.tap(
        find.byKey(Key('master_catalog_add_${targetMaster.id}')),
      );
      await tester.pumpAndSettle();

      // Close sheet
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();

      final storedRows = await db.searchStoreProducts('store-1');
      expect(storedRows, hasLength(1));
      final addedRow = storedRows.single;
      expect(addedRow.id, isNot(startsWith('sp-')));
      expect(addedRow.id, matches(RegExp(r'^[0-9a-f-]{36}$')));
      expect(addedRow.masterProductId, targetMaster.id);

      // Toggling stock on the newly added item queues mutation with the real server UUID
      await tester.tap(find.byKey(Key('item_stock_switch_${addedRow.id}')));
      await tester.pumpAndSettle();

      final pending = await db.listPendingMutations('store-1');
      expect(pending, hasLength(1));
      expect(pending.single.entityId, addedRow.id);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });
}
