import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/feature_flags.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';

import 'test_fakes.dart';

void main() {
  testWidgets('renders 3-job + More navigation and hides AI assistant in MVP',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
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
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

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

  testWidgets('shows AI assistant entry point only when feature flag is enabled',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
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
            featureFlagsProvider.overrideWithValue(
              const OwnerFeatureFlags(aiAssistantEnabled: true),
            ),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('ai_assistant_fab')), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await connectivity.dispose();
      await db.close();
    }
  });
}
