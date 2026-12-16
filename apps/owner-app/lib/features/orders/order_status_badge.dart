import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';

class OrderStatusBadge extends StatelessWidget {
  const OrderStatusBadge({
    super.key,
    required this.status,
  });

  final String status;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final style = _styleForStatus(status, l10n);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: style.background,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: style.foreground.withValues(alpha: 0.3)),
      ),
      child: Text(
        style.label,
        style: TextStyle(
          color: style.foreground,
          fontSize: 13,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
  }

  static ({String label, Color background, Color foreground}) _styleForStatus(
    String status,
    AppLocalizations l10n,
  ) {
    return switch (status) {
      'PLACED' => (
          label: l10n.orderStatusPlaced,
          background: const Color(0xFFFFEDD5),
          foreground: const Color(0xFFC2410C),
        ),
      'ACCEPTED' => (
          label: l10n.orderStatusAccepted,
          background: const Color(0xFFDBEAFE),
          foreground: const Color(0xFF1D4ED8),
        ),
      'READY' => (
          label: l10n.orderStatusReady,
          background: const Color(0xFFDCFCE7),
          foreground: const Color(0xFF15803D),
        ),
      'OUT_FOR_DELIVERY' => (
          label: l10n.orderStatusOutForDelivery,
          background: const Color(0xFFCCFBF1),
          foreground: const Color(0xFF0F766E),
        ),
      'DELIVERED' => (
          label: l10n.orderStatusDelivered,
          background: const Color(0xFFF3F4F6),
          foreground: const Color(0xFF374151),
        ),
      'REJECTED' => (
          label: l10n.orderStatusRejected,
          background: const Color(0xFFFEE2E2),
          foreground: const Color(0xFFB91C1C),
        ),
      'DECLINED_TIMEOUT' => (
          label: l10n.orderStatusTimedOut,
          background: const Color(0xFFF3F4F6),
          foreground: const Color(0xFF4B5563),
        ),
      'CANCELLED' => (
          label: l10n.orderStatusCancelled,
          background: const Color(0xFFF3F4F6),
          foreground: const Color(0xFF4B5563),
        ),
      _ => (
          label: status,
          background: const Color(0xFFF3F4F6),
          foreground: const Color(0xFF374151),
        ),
    };
  }
}

String formatOrderElapsed(
  DateTime placedAtUtc,
  AppLocalizations l10n, {
  DateTime? now,
}) {
  final current = (now ?? DateTime.now()).toUtc();
  final diff = current.difference(placedAtUtc.toUtc());
  if (diff.isNegative || diff.inMinutes < 1) {
    return l10n.orderElapsedJustNow;
  }
  if (diff.inHours < 1) {
    return l10n.orderElapsedMinutes(diff.inMinutes);
  }
  return l10n.orderElapsedHours(diff.inHours);
}
