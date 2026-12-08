import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/feature_flags.dart';

void main() {
  testWidgets('renders 3-job + More navigation and hides AI assistant in MVP', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(child: ParamKiranaOwnerApp()),
    );

    expect(find.text('Orders'), findsOneWidget);
    expect(find.text('Items'), findsOneWidget);
    expect(find.text('Share'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(find.byKey(const Key('ai_assistant_fab')), findsNothing);
  });

  testWidgets('shows AI assistant entry point only when feature flag is enabled', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          featureFlagsProvider.overrideWithValue(
            const OwnerFeatureFlags(aiAssistantEnabled: true),
          ),
        ],
        child: const ParamKiranaOwnerApp(),
      ),
    );

    expect(find.byKey(const Key('ai_assistant_fab')), findsOneWidget);
  });
}
