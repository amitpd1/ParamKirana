import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/feature_flags.dart';
import 'core/providers/app_providers.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/auth_screen.dart';
import 'features/onboarding/onboarding_wizard_screen.dart';

export 'core/providers/app_providers.dart' show featureFlagsProvider;

class ParamKiranaOwnerApp extends ConsumerStatefulWidget {
  const ParamKiranaOwnerApp({
    super.key,
    this.initialHomeOverride,
    this.autoBootstrap = true,
  });

  /// Optional override used by smoke tests or deep links.
  final Widget? initialHomeOverride;
  final bool autoBootstrap;

  @override
  ConsumerState<ParamKiranaOwnerApp> createState() =>
      _ParamKiranaOwnerAppState();
}

class _ParamKiranaOwnerAppState extends ConsumerState<ParamKiranaOwnerApp> {
  @override
  void initState() {
    super.initState();
    if (widget.autoBootstrap && widget.initialHomeOverride == null) {
      Future.microtask(
        () => ref.read(authControllerProvider.notifier).bootstrap(),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final flags = ref.watch(featureFlagsProvider);

    Widget home;
    if (widget.initialHomeOverride != null) {
      home = widget.initialHomeOverride!;
    } else {
      switch (authState.status) {
        case AuthStatus.loading:
          home = const _BootstrapLoadingView();
        case AuthStatus.unauthenticated:
          home = const AuthScreen();
        case AuthStatus.needsOnboarding:
          home = const OnboardingWizardScreen();
        case AuthStatus.authenticated:
          home = OwnerHomeShell(flags: flags);
      }
    }

    return MaterialApp(
      onGenerateTitle: (context) => AppLocalizations.of(context)!.appTitle,
      locale: Locale(authState.localeCode),
      supportedLocales: const [
        Locale('en'),
        Locale('kn'),
      ],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0F766E)),
        useMaterial3: true,
        fontFamilyFallback: const ['Noto Sans Kannada'],
        textTheme: const TextTheme(
          bodyMedium: TextStyle(fontSize: 16),
          labelLarge: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
      ),
      home: home,
    );
  }
}

class _BootstrapLoadingView extends StatelessWidget {
  const _BootstrapLoadingView();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(child: CircularProgressIndicator()),
    );
  }
}

class OwnerHomeShell extends ConsumerStatefulWidget {
  const OwnerHomeShell({super.key, required this.flags});

  final OwnerFeatureFlags flags;

  @override
  ConsumerState<OwnerHomeShell> createState() => _OwnerHomeShellState();
}

class _OwnerHomeShellState extends ConsumerState<OwnerHomeShell> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authControllerProvider);
    final store = authState.storeOverview?.store;
    final isOpen = store?.isOpenNow ?? true;

    return Scaffold(
      appBar: AppBar(
        title: Text(store?.name ?? l10n.appTitle),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Chip(
              label: Text(
                isOpen ? l10n.shopStatusOnline : l10n.shopStatusClosed,
              ),
            ),
          ),
        ],
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: [
          Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                l10n.emptyOrdersToday,
                textAlign: TextAlign.center,
              ),
            ),
          ),
          Center(child: Text(l10n.itemsTabTitle)),
          Center(child: Text(l10n.shareTabTitle)),
          Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(l10n.moreTabTitle),
                const SizedBox(height: 16),
                OutlinedButton(
                  key: const Key('more_logout_button'),
                  onPressed: () {
                    unawaited(
                      ref.read(authControllerProvider.notifier).logout(),
                    );
                  },
                  child: Text(l10n.moreLogoutButton),
                ),
              ],
            ),
          ),
        ],
      ),
      // AI Assistant entry point is strictly gated by ai_assistant_enabled (false in MVP)
      floatingActionButton: widget.flags.aiAssistantEnabled
          ? FloatingActionButton.extended(
              key: const Key('ai_assistant_fab'),
              onPressed: () {},
              icon: const Icon(Icons.mic),
              label: Text(l10n.aiAssistantTitle),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.receipt_long),
            label: l10n.tabOrders,
          ),
          NavigationDestination(
            icon: const Icon(Icons.inventory_2),
            label: l10n.tabItems,
          ),
          NavigationDestination(
            icon: const Icon(Icons.qr_code_2),
            label: l10n.tabShare,
          ),
          NavigationDestination(
            icon: const Icon(Icons.more_horiz),
            label: l10n.tabMore,
          ),
        ],
      ),
    );
  }
}
