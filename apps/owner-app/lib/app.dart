import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/alerts/alert_health_controller.dart';
import 'core/alerts/oem_battery_guide_screen.dart';
import 'core/alerts/order_alarm_models.dart';
import 'core/feature_flags.dart';
import 'core/providers/app_providers.dart';
import 'features/ai_assistant/ai_assistant_sheet.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/auth_screen.dart';
import 'features/items/items_tab_view.dart';
import 'features/more/more_tab_view.dart';
import 'features/onboarding/onboarding_wizard_screen.dart';
import 'features/orders/incoming_order_alert_overlay.dart';
import 'features/orders/order_detail_screen.dart';
import 'features/orders/order_reject_dialog.dart';
import 'features/orders/orders_controller.dart';
import 'features/orders/orders_inbox_view.dart';
import 'features/share/share_tab_view.dart';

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
    final localeCode = ref.watch(
      authControllerProvider.select((s) => s.localeCode),
    );

    return MaterialApp(
      onGenerateTitle: (context) => AppLocalizations.of(context)!.appTitle,
      locale: Locale(localeCode),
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
      home: widget.initialHomeOverride ?? const _AuthRootGate(),
    );
  }
}

/// Switches the root route between loading, auth, onboarding, and home shell
/// inside [MaterialApp]'s Navigator so auth changes (e.g. DPDP account deletion
/// or session expiry from a pushed screen) always update the root route.
class _AuthRootGate extends ConsumerWidget {
  const _AuthRootGate();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authStatus = ref.watch(
      authControllerProvider.select((s) => s.status),
    );
    final flags = ref.watch(featureFlagsProvider);

    switch (authStatus) {
      case AuthStatus.loading:
        return const _BootstrapLoadingView();
      case AuthStatus.unauthenticated:
        return const AuthScreen();
      case AuthStatus.needsOnboarding:
        return const OnboardingWizardScreen();
      case AuthStatus.authenticated:
        return OwnerHomeShell(flags: flags);
    }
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

class _OwnerHomeShellState extends ConsumerState<OwnerHomeShell>
    with WidgetsBindingObserver {
  int _selectedIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(
      () => ref.read(alertHealthControllerProvider.notifier).refreshHealth(),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(
        ref.read(alertHealthControllerProvider.notifier).refreshHealth(),
      );
      unawaited(ref.read(ordersControllerProvider.notifier).refreshOrders());
      unawaited(
        ref.read(authControllerProvider.notifier).syncDevicePushToken(),
      );
    }
  }

  void _openBatteryGuide() {
    unawaited(
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => const OemBatteryGuideScreen(),
        ),
      ),
    );
  }

  void _openOrderDetail(String orderId) {
    unawaited(
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OrderDetailScreen(orderId: orderId),
        ),
      ),
    );
  }

  Future<void> _handleIncomingOrderAccept(
    OrderAlarmPayload alarmOrder,
    int prepMinutes,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: alarmOrder.orderId,
            reason: 'ACCEPTED',
          ),
    );
    final res = await ref.read(ordersControllerProvider.notifier).acceptOrder(
          orderId: alarmOrder.orderId,
          estimatedReadyMinutes: prepMinutes,
        );
    if (!mounted) return;
    if (res.outcome == OrderActionOutcome.alreadyHandled) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.orderAlreadyHandledMessage)),
      );
    } else if (!res.isSuccess) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message ?? l10n.genericErrorTryAgain)),
      );
    }
  }

  Future<void> _handleIncomingOrderReject(OrderAlarmPayload alarmOrder) async {
    final l10n = AppLocalizations.of(context)!;
    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: alarmOrder.orderId,
            reason: 'REJECT_FLOW_OPENED',
          ),
    );
    final reason = await showRejectOrderReasonDialog(context);
    if (!mounted || reason == null) return;
    final res = await ref.read(ordersControllerProvider.notifier).rejectOrder(
          orderId: alarmOrder.orderId,
          reason: reason,
        );
    if (!mounted) return;
    if (res.outcome == OrderActionOutcome.alreadyHandled) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.orderAlreadyHandledMessage)),
      );
    } else if (!res.isSuccess) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message ?? l10n.genericErrorTryAgain)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authControllerProvider);
    final alertState = ref.watch(alertHealthControllerProvider);
    final ordersState = ref.watch(ordersControllerProvider);
    final store = authState.storeOverview?.store;
    final isOpen = store?.isOpenNow ?? true;
    final activeAlarm = alertState.activeAlarmOrder;
    final showIncomingOrderAlert = alertState.isAlarmRinging &&
        activeAlarm != null &&
        activeAlarm.orderId != AlertHealthController.testOrderId;

    return Scaffold(
      appBar: AppBar(
        title: Text(store?.name ?? l10n.appTitle),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: ActionChip(
              key: const Key('home_shop_open_toggle'),
              avatar: Icon(
                isOpen ? Icons.check_circle : Icons.pause_circle_filled,
                size: 18,
                color: isOpen
                    ? const Color(0xFF15803D)
                    : const Color(0xFFB91C1C),
              ),
              backgroundColor: isOpen
                  ? const Color(0xFFDCFCE7)
                  : const Color(0xFFFEE2E2),
              label: Text(
                isOpen ? l10n.shopStatusOnline : l10n.shopStatusClosed,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: isOpen
                      ? const Color(0xFF14532D)
                      : const Color(0xFF991B1B),
                ),
              ),
              onPressed: authState.isBusy
                  ? null
                  : () {
                      unawaited(
                        ref
                            .read(authControllerProvider.notifier)
                            .toggleStoreOpen(),
                      );
                    },
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          if (showIncomingOrderAlert)
            IncomingOrderAlertOverlay(
              alarmOrder: activeAlarm,
              onOpenOrder: _openOrderDetail,
              onAcceptOrder: _handleIncomingOrderAccept,
              onRejectOrder: _handleIncomingOrderReject,
            ),
          if (!alertState.health.isHealthy)
            Material(
              color: const Color(0xFFFEF3C7),
              child: InkWell(
                key: const Key('home_alert_health_warning_banner'),
                onTap: _openBatteryGuide,
                child: Padding(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.warning_amber_rounded,
                        color: Color(0xFF92400E),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          l10n.alertsHomeWarningBanner,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF78350F),
                          ),
                        ),
                      ),
                      const Icon(
                        Icons.chevron_right,
                        color: Color(0xFF92400E),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          Expanded(
            child: IndexedStack(
              index: _selectedIndex,
              children: [
                OrdersInboxView(onOpenOrder: _openOrderDetail),
                const ItemsTabView(),
                const ShareTabView(),
                MoreTabView(onOpenBatteryGuide: _openBatteryGuide),
              ],
            ),
          ),
        ],
      ),
      // AI Assistant entry point is strictly gated by ai_assistant_enabled (false in MVP)
      floatingActionButton: widget.flags.aiAssistantEnabled
          ? FloatingActionButton.extended(
              key: const Key('ai_assistant_fab'),
              onPressed: () => unawaited(showAiAssistantSheet(context, ref)),
              icon: const Icon(Icons.mic),
              label: Text(l10n.aiAssistantTitle),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
        destinations: [
          NavigationDestination(
            icon: ordersState.newOrderCount > 0
                ? Badge.count(
                    count: ordersState.newOrderCount,
                    backgroundColor: const Color(0xFFEA580C),
                    child: const Icon(Icons.receipt_long),
                  )
                : const Icon(Icons.receipt_long),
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
