import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/alerts/order_alarm_models.dart';
import '../../core/formatters/indian_formatters.dart';
import '../../core/providers/app_providers.dart';
import 'order_reject_dialog.dart';
import 'orders_controller.dart';

/// High-visibility incoming new order alert card/overlay displayed whenever
/// `OrderAlarmService` is ringing for a live order.
/// Tapping Accept or Reject immediately silences the looping shop bell.
class IncomingOrderAlertOverlay extends ConsumerStatefulWidget {
  const IncomingOrderAlertOverlay({
    super.key,
    required this.alarmOrder,
    required this.onOpenOrder,
    this.onAcceptOrder,
    this.onRejectOrder,
  });

  final OrderAlarmPayload alarmOrder;
  final void Function(String orderId) onOpenOrder;
  final Future<void> Function(OrderAlarmPayload alarmOrder, int prepMinutes)?
      onAcceptOrder;
  final Future<void> Function(OrderAlarmPayload alarmOrder)? onRejectOrder;

  @override
  ConsumerState<IncomingOrderAlertOverlay> createState() =>
      _IncomingOrderAlertOverlayState();
}

class _IncomingOrderAlertOverlayState
    extends ConsumerState<IncomingOrderAlertOverlay> {
  int _selectedPrepMinutes = 30;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ordersState = ref.watch(ordersControllerProvider);
    final isBusy = ordersState.isMutating;
    final totalFormatted = formatInrFromPaise(widget.alarmOrder.totalPaise);

    return Material(
      key: const Key('incoming_order_alert_overlay'),
      color: const Color(0xFF9A3412),
      elevation: 8,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(
                    Icons.notifications_active,
                    color: Colors.white,
                    size: 32,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.incomingAlertBannerTitle(
                            widget.alarmOrder.orderNumber,
                          ),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          widget.alarmOrder.escalationStep > 0
                              ? l10n.incomingAlertEscalationSubtitle(
                                  totalFormatted,
                                )
                              : l10n.incomingAlertTotalSubtitle(totalFormatted),
                          style: const TextStyle(
                            color: Color(0xFFFFEDD5),
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    key: const Key('incoming_alert_view_order_button'),
                    style: TextButton.styleFrom(
                      foregroundColor: Colors.white,
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () =>
                        widget.onOpenOrder(widget.alarmOrder.orderId),
                    child: Text(l10n.incomingAlertViewOrder),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [15, 30, 45].map((minutes) {
                  final selected = _selectedPrepMinutes == minutes;
                  return ChoiceChip(
                    key: Key('incoming_alert_prep_$minutes'),
                    label: Text(
                      l10n.orderPrepMinutesChip(minutes),
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: selected
                            ? const Color(0xFF9A3412)
                            : const Color(0xFF1C1917),
                      ),
                    ),
                    selected: selected,
                    selectedColor: Colors.white,
                    backgroundColor: const Color(0xFFFED7AA),
                    onSelected: isBusy
                        ? null
                        : (_) => setState(() => _selectedPrepMinutes = minutes),
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      key: const Key('incoming_alert_reject_button'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFB91C1C),
                        foregroundColor: Colors.white,
                        minimumSize: const Size.fromHeight(54),
                      ),
                      onPressed: isBusy ? null : _handleReject,
                      icon: const Icon(Icons.close),
                      label: Text(l10n.orderRejectButton),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    flex: 2,
                    child: FilledButton.icon(
                      key: const Key('incoming_alert_accept_button'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF15803D),
                        foregroundColor: Colors.white,
                        minimumSize: const Size.fromHeight(54),
                      ),
                      onPressed: isBusy ? null : _handleAccept,
                      icon: const Icon(Icons.check_circle),
                      label: Text(l10n.orderAcceptButton),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _handleAccept() async {
    final onAcceptOrder = widget.onAcceptOrder;
    if (onAcceptOrder != null) {
      await onAcceptOrder(widget.alarmOrder, _selectedPrepMinutes);
      return;
    }

    // Capture dependencies before stopAlarm() because stopping the alarm
    // unmounts this overlay from its parent shell.
    final l10n = AppLocalizations.of(context)!;
    final messenger = ScaffoldMessenger.maybeOf(context);
    final ordersNotifier = ref.read(ordersControllerProvider.notifier);
    final orderId = widget.alarmOrder.orderId;
    final prepMinutes = _selectedPrepMinutes;

    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: orderId,
            reason: 'ACCEPTED',
          ),
    );
    final res = await ordersNotifier.acceptOrder(
      orderId: orderId,
      estimatedReadyMinutes: prepMinutes,
    );
    if (res.outcome == OrderActionOutcome.alreadyHandled) {
      messenger?.showSnackBar(
        SnackBar(content: Text(l10n.orderAlreadyHandledMessage)),
      );
    } else if (!res.isSuccess) {
      messenger?.showSnackBar(
        SnackBar(content: Text(res.message ?? l10n.genericErrorTryAgain)),
      );
    }
  }

  Future<void> _handleReject() async {
    final onRejectOrder = widget.onRejectOrder;
    if (onRejectOrder != null) {
      await onRejectOrder(widget.alarmOrder);
      return;
    }

    // Capture dependencies before stopAlarm() so unmounting this overlay does
    // not abort the reject API call once the owner confirms a reason.
    final l10n = AppLocalizations.of(context)!;
    final messenger = ScaffoldMessenger.maybeOf(context);
    final ordersNotifier = ref.read(ordersControllerProvider.notifier);
    final orderId = widget.alarmOrder.orderId;

    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: orderId,
            reason: 'REJECT_FLOW_OPENED',
          ),
    );
    final reason = await showRejectOrderReasonDialog(context);
    if (reason == null) return;
    final res = await ordersNotifier.rejectOrder(
      orderId: orderId,
      reason: reason,
    );
    if (res.outcome == OrderActionOutcome.alreadyHandled) {
      messenger?.showSnackBar(
        SnackBar(content: Text(l10n.orderAlreadyHandledMessage)),
      );
    } else if (!res.isSuccess) {
      messenger?.showSnackBar(
        SnackBar(content: Text(res.message ?? l10n.genericErrorTryAgain)),
      );
    }
  }
}
