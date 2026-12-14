import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';

import '../test_fakes.dart';

void main() {
  testWidgets(
      'Auth screen enforces DPDP 18+ consent, supports language switch, and auto-reads OTP via SMS Retriever into onboarding',
      (tester) async {
    final api = FakeOwnerApiGateway(
      verifyReturnsStoreId: null,
      masterCatalog: sampleMasterCatalog(),
    );
    final storage = InMemoryTokenStorage();
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: true);
    final smsRetriever = FakeSmsRetrieverService(codeToEmit: '654321');

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider.overrideWithValue(storage),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            smsRetrieverProvider.overrideWithValue(smsRetriever),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    // Language switch updates localized copy (English -> Kannada -> English).
    await tester.tap(find.byKey(const Key('lang_chip_kn')));
    await tester.pumpAndSettle();
    expect(find.text('6 ಅಂಕಿಗಳ OTP ಪಡೆಯಿರಿ'), findsOneWidget);

    await tester.tap(find.byKey(const Key('lang_chip_en')));
    await tester.pumpAndSettle();
    expect(find.text('Get 6-Digit OTP'), findsOneWidget);

    // Rejects phone request if DPDP 18+ consent checkbox is unchecked.
    await tester.enterText(
      find.byKey(const Key('auth_phone_input')),
      '9876543210',
    );
    await tester.tap(find.byKey(const Key('auth_send_otp_button')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('auth_error_banner')), findsOneWidget);
    expect(api.requestedOtpPhones, isEmpty);

    // Accept DPDP 18+ consent -> request OTP -> SMS Retriever auto-fills & verifies -> enters Step 1 of onboarding!
    await tester.tap(find.byKey(const Key('auth_consent_checkbox')));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('auth_send_otp_button')));
    await tester.pumpAndSettle();

    expect(api.requestedOtpPhones, ['+919876543210']);
    expect(api.verifiedOtpPayloads, hasLength(1));
    expect(api.verifiedOtpPayloads.single['code'], '654321');
    expect(api.verifiedOtpPayloads.single['consentVersion'], '1.0');
    expect(api.verifiedOtpPayloads.single['platform'], 'ANDROID');

      // Automatically routed to Step 1 of the 5-step Guided Onboarding Wizard.
      expect(find.byKey(const Key('onboarding_step_progress')), findsOneWidget);
      expect(find.text('Step 1 of 5'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await connectivity.dispose();
      await db.close();
    }
  });
}
