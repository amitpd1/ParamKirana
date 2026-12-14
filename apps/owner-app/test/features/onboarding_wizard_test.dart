import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';
import 'package:paramkirana_owner/features/onboarding/onboarding_services.dart';

import '../test_fakes.dart';

void main() {
  testWidgets(
      'completes full 5-step guided onboarding wizard and publishes shop with starter catalog',
      (tester) async {
    final api = FakeOwnerApiGateway(masterCatalog: sampleMasterCatalog());
    final storage = InMemoryTokenStorage(
      initialSession: const AuthSession(
        accessToken: 'jwt-before-store',
        refreshToken: 'refresh-1234567890',
        deviceId: 'device-1',
        user: AuthUser(
          id: 'user-1',
          role: 'CUSTOMER',
          phoneMasked: '98XXXX3210',
          storeId: null,
        ),
      ),
    );
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(storage),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            shopPhotoPickerProvider.overrideWithValue(
              FakeShopPhotoPicker(
                photoToReturn: const ShopPhotoData(
                  bytes: [1, 2, 3, 4],
                  fileName: 'shopfront.jpg',
                ),
              ),
            ),
            locationCaptureProvider.overrideWithValue(
              FakeLocationCaptureService(
                pinToReturn: const GpsPin(lat: 12.9279, lng: 77.5838),
              ),
            ),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    // --- Step 1: Shop Identity ---
    expect(find.text('Step 1 of 5'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('onboarding_shop_name_input')),
      'Ravi Kirana Stores',
    );
    await tester.pump();
    expect(
      find.text('Your shop link: paramkirana.in/ravi-kirana-stores'),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('onboarding_pick_photo_button')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('onboarding_photo_selected_label')), findsOneWidget);

    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();

    // --- Step 2: Location ---
    expect(find.text('Step 2 of 5'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('onboarding_address_input')),
      '12 4th Block, Jayanagar',
    );
    await tester.enterText(
      find.byKey(const Key('onboarding_landmark_input')),
      'Near Metro Station',
    );
    await tester.enterText(
      find.byKey(const Key('onboarding_pincode_input')),
      '560041',
    );
    await tester.ensureVisible(
      find.byKey(const Key('onboarding_capture_gps_button')),
    );
    await tester.tap(find.byKey(const Key('onboarding_capture_gps_button')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('onboarding_gps_saved_label')), findsOneWidget);

    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();

    // --- Step 3: Hours & Delivery ---
    expect(find.text('Step 3 of 5'), findsOneWidget);
    expect(find.text('Daily hours: 07:00 – 22:00'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('onboarding_min_order_input')),
      '100',
    );
    await tester.enterText(
      find.byKey(const Key('onboarding_delivery_fee_input')),
      '20',
    );
    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();

    // --- Step 4: Payments & FSSAI ---
    expect(find.text('Step 4 of 5'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('onboarding_upi_id_input')),
      'ravikirana@okaxis',
    );
    // Enter invalid FSSAI first to verify client validation.
    await tester.enterText(
      find.byKey(const Key('onboarding_fssai_input')),
      '12345',
    );
    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('onboarding_error_banner')), findsOneWidget);
    expect(api.createdStoreRequests, isEmpty);

    // Fix FSSAI to 14 digits and save store.
    await tester.enterText(
      find.byKey(const Key('onboarding_fssai_input')),
      '11223344556677',
    );
    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();

    expect(api.createdStoreRequests, hasLength(1));
    final createdReq = api.createdStoreRequests.single;
    expect(createdReq.name, 'Ravi Kirana Stores');
    expect(createdReq.pincode, '560041');
    expect(createdReq.lat, 12.9279);
    expect(createdReq.minOrderPaise, 10000);
    expect(createdReq.deliveryFeePaise, 2000);
    expect(createdReq.upiId, 'ravikirana@okaxis');
    expect(createdReq.fssaiNumber, '11223344556677');
    expect(api.uploadedImageCount, 1);

    // --- Step 5: Pick-and-Price Starter Catalog ---
    expect(find.text('Step 5 of 5'), findsOneWidget);
    expect(find.text('3 items selected'), findsOneWidget);

    // Apply 5% quick discount and uncheck one item (mp-3).
    await tester.tap(find.byKey(const Key('onboarding_discount_5')));
    await tester.pumpAndSettle();
    expect(find.textContaining('₹28.50'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('onboarding_item_mp-3')));
    await tester.tap(find.byKey(const Key('onboarding_item_mp-3')));
    await tester.pumpAndSettle();
    expect(find.text('2 items selected'), findsOneWidget);

    // Publish shop!
    await tester.tap(find.byKey(const Key('onboarding_primary_button')));
    await tester.pumpAndSettle();

    expect(api.bulkAddCalls, hasLength(1));
    expect(api.bulkAddCalls.single['defaultDiscountPercent'], 5);
    expect(
      (api.bulkAddCalls.single['masterProductIds'] as List<String>).toSet(),
      {'mp-1', 'mp-2'},
    );

      // Landed on the 3-job + More Owner Home Shell with AI assistant hidden!
      expect(find.text('Orders'), findsOneWidget);
      expect(find.text('Items'), findsOneWidget);
      expect(find.text('Share'), findsOneWidget);
      expect(find.text('More'), findsOneWidget);
      expect(find.byKey(const Key('ai_assistant_fab')), findsNothing);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await connectivity.dispose();
      await db.close();
    }
  });
}
