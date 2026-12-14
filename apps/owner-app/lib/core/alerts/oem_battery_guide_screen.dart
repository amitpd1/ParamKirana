import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/app_providers.dart';
import 'alert_health_controller.dart';
import 'order_alarm_models.dart';

/// Guided "Keep Alerts Working" screen for Indian Android OEM battery savers.
/// Designed for ≥16sp text, ≥48dp touch targets, and sunlight-readable contrast.
class OemBatteryGuideScreen extends ConsumerStatefulWidget {
  const OemBatteryGuideScreen({super.key});

  @override
  ConsumerState<OemBatteryGuideScreen> createState() =>
      _OemBatteryGuideScreenState();
}

class _OemBatteryGuideScreenState extends ConsumerState<OemBatteryGuideScreen>
    with WidgetsBindingObserver {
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(alertHealthControllerProvider);
    final controller = ref.read(alertHealthControllerProvider.notifier);
    final health = state.health;
    final steps = _stepsForOem(l10n, health.oem);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.alertsGuideTitle),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _StatusSummaryCard(
              key: const Key('alerts_health_summary_card'),
              isHealthy: health.isHealthy,
              title: health.isHealthy
                  ? l10n.alertsStatusReadyTitle
                  : l10n.alertsStatusActionNeededTitle,
              subtitle: health.isHealthy
                  ? l10n.alertsStatusReadySubtitle
                  : l10n.alertsStatusActionNeededSubtitle,
              oemLabel: l10n.alertsDetectedPhoneLabel(health.oem.displayName),
            ),
            const SizedBox(height: 16),
            _CheckStatusTile(
              key: const Key('alerts_check_notifications'),
              label: l10n.alertsCheckNotificationsLabel,
              passed: health.notificationsEnabled,
              okLabel: l10n.alertsCheckOk,
              fixLabel: l10n.alertsCheckNeedsFix,
            ),
            const SizedBox(height: 8),
            _CheckStatusTile(
              key: const Key('alerts_check_battery'),
              label: l10n.alertsCheckBatteryLabel,
              passed: health.isIgnoringBatteryOptimizations,
              okLabel: l10n.alertsCheckOk,
              fixLabel: l10n.alertsCheckNeedsFix,
            ),
            const SizedBox(height: 8),
            _CheckStatusTile(
              key: const Key('alerts_check_fullscreen'),
              label: l10n.alertsCheckFullScreenLabel,
              passed: health.canUseFullScreenIntent,
              okLabel: l10n.alertsCheckOk,
              fixLabel: l10n.alertsCheckNeedsFix,
            ),
            const SizedBox(height: 20),
            Text(
              l10n.alertsOemStepsHeading(health.oem.displayName),
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
            ),
            const SizedBox(height: 10),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (var i = 0; i < steps.length; i++) ...[
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          CircleAvatar(
                            radius: 14,
                            backgroundColor:
                                Theme.of(context).colorScheme.primaryContainer,
                            child: Text(
                              '${i + 1}',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: Theme.of(context)
                                    .colorScheme
                                    .onPrimaryContainer,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              steps[i],
                              style: const TextStyle(fontSize: 16, height: 1.4),
                            ),
                          ),
                        ],
                      ),
                      if (i != steps.length - 1) const SizedBox(height: 12),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            if (health.oem.hasDedicatedAutostartSettings) ...[
              FilledButton.icon(
                key: const Key('alerts_open_autostart_button'),
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                onPressed: () {
                  unawaited(controller.openOemAutostartSettings());
                },
                icon: const Icon(Icons.bolt),
                label: Text(l10n.alertsOpenAutostartButton),
              ),
              const SizedBox(height: 12),
            ],
            FilledButton.tonalIcon(
              key: const Key('alerts_allow_battery_button'),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: () {
                unawaited(controller.requestIgnoreBatteryOptimization());
              },
              icon: const Icon(Icons.battery_charging_full),
              label: Text(l10n.alertsAllowBatteryButton),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              key: const Key('alerts_open_notifications_button'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: () {
                unawaited(controller.openNotificationSettings());
              },
              icon: const Icon(Icons.notifications_active),
              label: Text(l10n.alertsOpenNotificationsButton),
            ),
            const SizedBox(height: 20),
            const Divider(),
            const SizedBox(height: 12),
            if (state.isAlarmRinging)
              FilledButton.icon(
                key: const Key('alerts_stop_test_bell_button'),
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(56),
                  backgroundColor: Colors.red.shade700,
                  foregroundColor: Colors.white,
                ),
                onPressed: () {
                  unawaited(
                    controller.stopAlarm(
                      orderId: AlertHealthController.testOrderId,
                      reason: 'TEST_BELL_STOPPED',
                    ),
                  );
                },
                icon: const Icon(Icons.notifications_off),
                label: Text(l10n.alertsStopTestBellButton),
              )
            else
              OutlinedButton.icon(
                key: const Key('alerts_test_bell_button'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(56),
                ),
                onPressed: () {
                  unawaited(controller.startTestAlarm());
                },
                icon: const Icon(Icons.volume_up),
                label: Text(l10n.alertsTestBellButton),
              ),
            const SizedBox(height: 12),
            TextButton.icon(
              key: const Key('alerts_recheck_button'),
              style: TextButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              onPressed: state.isChecking
                  ? null
                  : () {
                      unawaited(controller.refreshHealth());
                    },
              icon: const Icon(Icons.refresh),
              label: Text(l10n.alertsRecheckButton),
            ),
          ],
        ),
      ),
    );
  }

  List<String> _stepsForOem(AppLocalizations l10n, OemManufacturer oem) {
    return switch (oem) {
      OemManufacturer.xiaomi => [
          l10n.alertsOemStepXiaomi1,
          l10n.alertsOemStepXiaomi2,
          l10n.alertsOemStepXiaomi3,
        ],
      OemManufacturer.oppo => [
          l10n.alertsOemStepOppo1,
          l10n.alertsOemStepOppo2,
          l10n.alertsOemStepOppo3,
        ],
      OemManufacturer.vivo => [
          l10n.alertsOemStepVivo1,
          l10n.alertsOemStepVivo2,
          l10n.alertsOemStepVivo3,
        ],
      OemManufacturer.realme => [
          l10n.alertsOemStepRealme1,
          l10n.alertsOemStepRealme2,
          l10n.alertsOemStepRealme3,
        ],
      OemManufacturer.samsung => [
          l10n.alertsOemStepSamsung1,
          l10n.alertsOemStepSamsung2,
          l10n.alertsOemStepSamsung3,
        ],
      OemManufacturer.oneplus => [
          l10n.alertsOemStepOnePlus1,
          l10n.alertsOemStepOnePlus2,
          l10n.alertsOemStepOnePlus3,
        ],
      OemManufacturer.other => [
          l10n.alertsOemStepOther1,
          l10n.alertsOemStepOther2,
        ],
    };
  }
}

class _StatusSummaryCard extends StatelessWidget {
  const _StatusSummaryCard({
    super.key,
    required this.isHealthy,
    required this.title,
    required this.subtitle,
    required this.oemLabel,
  });

  final bool isHealthy;
  final String title;
  final String subtitle;
  final String oemLabel;

  @override
  Widget build(BuildContext context) {
    final bgColor = isHealthy ? const Color(0xFFDCFCE7) : const Color(0xFFFEF3C7);
    final fgColor = isHealthy ? const Color(0xFF14532D) : const Color(0xFF78350F);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: fgColor.withValues(alpha: 0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                isHealthy ? Icons.verified : Icons.warning_amber_rounded,
                color: fgColor,
                size: 28,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: fgColor,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            subtitle,
            style: TextStyle(fontSize: 16, color: fgColor, height: 1.35),
          ),
          const SizedBox(height: 10),
          Chip(
            key: const Key('alerts_detected_oem_chip'),
            label: Text(oemLabel),
          ),
        ],
      ),
    );
  }
}

class _CheckStatusTile extends StatelessWidget {
  const _CheckStatusTile({
    super.key,
    required this.label,
    required this.passed,
    required this.okLabel,
    required this.fixLabel,
  });

  final String label;
  final bool passed;
  final String okLabel;
  final String fixLabel;

  @override
  Widget build(BuildContext context) {
    final statusColor =
        passed ? const Color(0xFF15803D) : const Color(0xFFB45309);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        child: Row(
          children: [
            Icon(
              passed ? Icons.check_circle : Icons.error_outline,
              color: statusColor,
              size: 24,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
              ),
            ),
            Text(
              passed ? okLabel : fixLabel,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: statusColor,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
