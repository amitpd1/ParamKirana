import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'order_status_badge.dart';

class OrdersInboxView extends ConsumerWidget {
  const OrdersInboxView({
    super.key,
    required this.onOpenOrder,
  });

  final void Function(String orderId) onOpenOrder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(ordersControllerProvider);
    final controller = ref.read(ordersControllerProvider.notifier);

    final newOrders = state.newOrders;
    final inProgressOrders = state.inProgressOrders;
    final completedOrders = state.completedOrders;
    final hasAny = state.orders.isNotEmpty;

    return RefreshIndicator(
      onRefresh: controller.refreshOrders,
      child: !hasAny
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(24),
              children: [
                const SizedBox(height: 48),
                Icon(
                  Icons.receipt_long_outlined,
                  size: 64,
                  color: Theme.of(context).colorScheme.outline,
                ),
                const SizedBox(height: 16),
                Text(
                  l10n.emptyOrdersToday,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 17, height: 1.4),
                ),
                const SizedBox(height: 20),
                Center(
                  child: OutlinedButton.icon(
                    key: const Key('orders_refresh_button'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(180, 48),
                    ),
                    onPressed: state.isLoading
                        ? null
                        : () {
                            unawaited(controller.refreshOrders());
                          },
                    icon: const Icon(Icons.refresh),
                    label: Text(l10n.ordersRefreshButton),
                  ),
                ),
              ],
            )
          : ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
              children: [
                if (newOrders.isNotEmpty) ...[
                  _SectionHeader(
                    key: const Key('orders_section_new'),
                    title: l10n.ordersSectionNew(newOrders.length),
                    accentColor: const Color(0xFFC2410C),
                  ),
                  const SizedBox(height: 8),
                  for (final order in newOrders) ...[
                    _OrderSummaryCard(
                      order: order,
                      highlighted: true,
                      onTap: () => onOpenOrder(order.id),
                    ),
                    const SizedBox(height: 10),
                  ],
                  const SizedBox(height: 8),
                ],
                if (inProgressOrders.isNotEmpty) ...[
                  _SectionHeader(
                    key: const Key('orders_section_in_progress'),
                    title: l10n.ordersSectionInProgress(
                      inProgressOrders.length,
                    ),
                    accentColor: const Color(0xFF1D4ED8),
                  ),
                  const SizedBox(height: 8),
                  for (final order in inProgressOrders) ...[
                    _OrderSummaryCard(
                      order: order,
                      onTap: () => onOpenOrder(order.id),
                    ),
                    const SizedBox(height: 10),
                  ],
                  const SizedBox(height: 8),
                ],
                if (completedOrders.isNotEmpty) ...[
                  _SectionHeader(
                    key: const Key('orders_section_completed'),
                    title: l10n.ordersSectionCompleted(completedOrders.length),
                    accentColor: const Color(0xFF374151),
                  ),
                  const SizedBox(height: 8),
                  for (final order in completedOrders) ...[
                    _OrderSummaryCard(
                      order: order,
                      onTap: () => onOpenOrder(order.id),
                    ),
                    const SizedBox(height: 10),
                  ],
                ],
              ],
            ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({
    super.key,
    required this.title,
    required this.accentColor,
  });

  final String title;
  final Color accentColor;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 4,
          height: 20,
          decoration: BoxDecoration(
            color: accentColor,
            borderRadius: BorderRadius.circular(4),
          ),
        ),
        const SizedBox(width: 8),
        Text(
          title,
          style: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w800,
            color: accentColor,
          ),
        ),
      ],
    );
  }
}

class _OrderSummaryCard extends StatelessWidget {
  const _OrderSummaryCard({
    required this.order,
    required this.onTap,
    this.highlighted = false,
  });

  final OwnerOrderDto order;
  final VoidCallback onTap;
  final bool highlighted;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final customerDisplay = (order.customerName != null &&
            order.customerName!.trim().isNotEmpty)
        ? order.customerName!.trim()
        : l10n.orderCustomerFallback;

    return Card(
      key: Key('order_card_${order.id}'),
      margin: EdgeInsets.zero,
      elevation: highlighted ? 3 : 1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: highlighted
              ? const Color(0xFFEA580C)
              : Theme.of(context).colorScheme.outlineVariant,
          width: highlighted ? 2 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '#${order.orderNumber}',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  OrderStatusBadge(status: order.status),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      customerDisplay,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  Text(
                    formatInrFromPaise(order.totalPaise),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  _MiniTag(
                    icon: order.isPickup
                        ? Icons.storefront
                        : Icons.delivery_dining,
                    label: order.isPickup
                        ? l10n.orderFulfillmentPickup
                        : l10n.orderFulfillmentDelivery,
                  ),
                  _MiniTag(
                    icon: Icons.shopping_basket_outlined,
                    label: l10n.orderItemsCount(order.itemCount),
                  ),
                  _MiniTag(
                    icon: order.isPaid
                        ? Icons.check_circle
                        : Icons.currency_rupee,
                    label: order.isPaid
                        ? l10n.orderPaymentPaidBadge
                        : (order.paymentMethod == 'UPI_DIRECT'
                            ? l10n.orderPaymentUpiLabel
                            : l10n.orderPaymentCashLabel),
                    tint: order.isPaid ? const Color(0xFF15803D) : null,
                  ),
                  Text(
                    formatOrderElapsed(order.placedAt, l10n),
                    style: TextStyle(
                      fontSize: 14,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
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
}

class _MiniTag extends StatelessWidget {
  const _MiniTag({
    required this.icon,
    required this.label,
    this.tint,
  });

  final IconData icon;
  final String label;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    final color = tint ?? Theme.of(context).colorScheme.onSurfaceVariant;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: color),
        const SizedBox(width: 4),
        Text(
          label,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: color,
          ),
        ),
      ],
    );
  }
}
