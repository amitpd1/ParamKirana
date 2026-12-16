import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'order_reject_dialog.dart';
import 'order_status_badge.dart';
import 'orders_controller.dart';

class OrderDetailScreen extends ConsumerStatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderId,
  });

  final String orderId;

  @override
  ConsumerState<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends ConsumerState<OrderDetailScreen> {
  int _selectedPrepMinutes = 30;
  bool _loadingDetail = false;
  String? _conflictNotice;

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadLatest);
  }

  Future<void> _loadLatest() async {
    if (!mounted) return;
    setState(() => _loadingDetail = true);
    await ref
        .read(ordersControllerProvider.notifier)
        .loadOrderDetail(widget.orderId);
    if (!mounted) return;
    setState(() => _loadingDetail = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ordersState = ref.watch(ordersControllerProvider);
    final order = ordersState.findById(widget.orderId);
    final deliveryLink = ordersState.deliveryLinksByOrderId[widget.orderId];

    return Scaffold(
      appBar: AppBar(
        title: Text(
          order != null
              ? l10n.orderDetailTitle(order.orderNumber)
              : l10n.tabOrders,
        ),
      ),
      body: order == null
          ? Center(
              child: _loadingDetail
                  ? const CircularProgressIndicator()
                  : Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            l10n.orderNotFoundMessage,
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 16),
                          ),
                          const SizedBox(height: 16),
                          FilledButton(
                            onPressed: _loadLatest,
                            child: Text(l10n.ordersRefreshButton),
                          ),
                        ],
                      ),
                    ),
            )
          : SafeArea(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                children: [
                  if (_conflictNotice != null) ...[
                    Container(
                      key: const Key('order_conflict_banner'),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFD97706)),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.info_outline,
                            color: Color(0xFF92400E),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              _conflictNotice!,
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF78350F),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  _buildHeaderCard(context, l10n, order),
                  const SizedBox(height: 12),
                  if (order.isPickup &&
                      order.isReady &&
                      order.pickupCode != null &&
                      order.pickupCode!.isNotEmpty) ...[
                    _buildPickupCodeCard(l10n, order.pickupCode!),
                    const SizedBox(height: 12),
                  ],
                  if (order.isDelivery &&
                      (order.isOutForDelivery || deliveryLink != null)) ...[
                    _buildDeliveryLinkCard(context, l10n, order, deliveryLink),
                    const SizedBox(height: 12),
                  ],
                  _buildItemsCard(
                    context,
                    l10n,
                    order,
                    isMutating: ordersState.isMutating,
                  ),
                  const SizedBox(height: 12),
                  _buildTotalsCard(l10n, order),
                  const SizedBox(height: 16),
                  _buildPrimaryActions(
                    context,
                    l10n,
                    order,
                    isMutating: ordersState.isMutating,
                  ),
                  if (_canShowPaymentCard(order)) ...[
                    const SizedBox(height: 16),
                    _buildPaymentCard(
                      context,
                      l10n,
                      order,
                      isMutating: ordersState.isMutating,
                    ),
                  ],
                ],
              ),
            ),
    );
  }

  Widget _buildHeaderCard(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order,
  ) {
    final address = order.addressSnapshot;
    final addressLine = address?['addressLine'] as String?;
    final landmark = address?['landmark'] as String?;
    final pincode = address?['pincode'] as String?;
    final customerDisplay = (order.customerName != null &&
            order.customerName!.trim().isNotEmpty)
        ? order.customerName!.trim()
        : l10n.orderCustomerFallback;

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                OrderStatusBadge(status: order.status),
                const SizedBox(width: 8),
                Chip(
                  avatar: Icon(
                    order.isPickup ? Icons.storefront : Icons.delivery_dining,
                    size: 18,
                  ),
                  label: Text(
                    order.isPickup
                        ? l10n.orderFulfillmentPickup
                        : l10n.orderFulfillmentDelivery,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              customerDisplay,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            if (order.customerPhoneMasked != null &&
                order.customerPhoneMasked!.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                order.customerPhoneMasked!,
                style: TextStyle(
                  fontSize: 15,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ],
            const SizedBox(height: 4),
            Text(
              formatIstDateTime(order.placedAt),
              style: TextStyle(
                fontSize: 14,
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            if (order.estimatedReadyMinutes != null) ...[
              const SizedBox(height: 6),
              Text(
                l10n.orderEstimatedReadySummary(order.estimatedReadyMinutes!),
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            if (order.isDelivery &&
                addressLine != null &&
                addressLine.trim().isNotEmpty) ...[
              const Divider(height: 20),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.location_on_outlined, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          addressLine.trim(),
                          style: const TextStyle(fontSize: 16),
                        ),
                        if (landmark != null && landmark.trim().isNotEmpty)
                          Text(
                            l10n.orderLandmarkPrefix(landmark.trim()),
                            style: TextStyle(
                              fontSize: 15,
                              color: Theme.of(context)
                                  .colorScheme
                                  .onSurfaceVariant,
                            ),
                          ),
                        if (pincode != null && pincode.trim().isNotEmpty)
                          Text(
                            pincode.trim(),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
            if (order.customerNote != null &&
                order.customerNote!.trim().isNotEmpty) ...[
              const Divider(height: 20),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.sticky_note_2_outlined, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      order.customerNote!.trim(),
                      style: const TextStyle(
                        fontSize: 15,
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPickupCodeCard(AppLocalizations l10n, String pickupCode) {
    return Container(
      key: const Key('order_pickup_code_card'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFDCFCE7),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF15803D), width: 1.5),
      ),
      child: Column(
        children: [
          Text(
            l10n.orderPickupCodeTitle,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: Color(0xFF14532D),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            pickupCode,
            key: const Key('order_pickup_code_value'),
            style: const TextStyle(
              fontSize: 34,
              fontWeight: FontWeight.w900,
              letterSpacing: 8,
              color: Color(0xFF14532D),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.orderPickupCodeSubtitle,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 14, color: Color(0xFF166534)),
          ),
        ],
      ),
    );
  }

  Widget _buildDeliveryLinkCard(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order,
    DeliveryHelperLinkDto? deliveryLink,
  ) {
    return Container(
      key: const Key('order_delivery_link_card'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFCCFBF1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF0F766E)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.orderDeliveryHelperTitle,
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w800,
              color: Color(0xFF115E59),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            deliveryLink != null
                ? l10n.orderDeliveryHelperSubtitle
                : l10n.orderDeliveryHelperActiveHint,
            style: const TextStyle(fontSize: 15, color: Color(0xFF134E4A)),
          ),
          if (deliveryLink != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              key: const Key('order_send_delivery_link_button'),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF0F766E),
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: () => _shareDeliveryLink(order, deliveryLink),
              icon: const Icon(Icons.share),
              label: Text(l10n.orderSendDeliveryLinkButton),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildItemsCard(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order, {
    required bool isMutating,
  }) {
    final items = order.typedItems;
    final canEditItems = order.isAccepted;

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.orderItemsHeading(order.itemCount),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (canEditItems)
                  Text(
                    l10n.orderEditItemsHint,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            for (var i = 0; i < items.length; i++) ...[
              _buildOrderItemRow(
                context,
                l10n,
                order,
                items[i],
                canEdit: canEditItems && !isMutating,
              ),
              if (i != items.length - 1) const Divider(height: 16),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildOrderItemRow(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order,
    OwnerOrderItemDto item, {
    required bool canEdit,
  }) {
    final removed = item.isRemoved;
    final weightLabel = item.weightGrams != null
        ? (item.weightGrams! >= 1000
            ? '${(item.weightGrams! / 1000).toStringAsFixed(item.weightGrams! % 1000 == 0 ? 0 : 1)} kg'
            : '${item.weightGrams} g')
        : null;

    return Row(
      key: Key('order_item_row_${item.id}'),
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        if (order.isAccepted)
          SizedBox(
            width: 48,
            height: 48,
            child: Checkbox(
              key: Key('order_item_checkbox_${item.id}'),
              value: !removed,
              onChanged: (!canEdit || removed)
                  ? null
                  : (checked) {
                      if (checked == false) {
                        unawaited(_markItemUnavailable(order, item));
                      }
                    },
            ),
          ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                item.nameSnapshotEn,
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  decoration: removed ? TextDecoration.lineThrough : null,
                  color: removed
                      ? Theme.of(context).colorScheme.onSurfaceVariant
                      : null,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                removed
                    ? l10n.orderItemUnavailableBadge
                    : [
                        if (weightLabel != null) weightLabel,
                        '${item.quantity} × ${formatInrFromPaise(item.unitPricePaise)}',
                      ].join(' · '),
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: removed ? FontWeight.w700 : FontWeight.w400,
                  color: removed
                      ? Colors.red.shade700
                      : Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
        if (order.isAccepted && !removed && item.quantity > 1)
          IconButton(
            key: Key('order_item_reduce_${item.id}'),
            tooltip: l10n.orderItemReduceQtyTooltip,
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: canEdit
                ? () => unawaited(
                      _reduceItemQuantity(order, item, item.quantity - 1),
                    )
                : null,
            icon: const Icon(Icons.remove_circle_outline),
          ),
        Text(
          formatInrFromPaise(item.lineTotalPaise),
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w700,
            decoration: removed ? TextDecoration.lineThrough : null,
            color: removed
                ? Theme.of(context).colorScheme.onSurfaceVariant
                : null,
          ),
        ),
      ],
    );
  }

  Widget _buildTotalsCard(AppLocalizations l10n, OwnerOrderDto order) {
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            _TotalRow(
              label: l10n.orderSubtotalLabel,
              value: formatInrFromPaise(order.subtotalPaise),
            ),
            const SizedBox(height: 6),
            _TotalRow(
              label: l10n.orderDeliveryFeeLabel,
              value: order.deliveryFeePaise == 0
                  ? l10n.orderDeliveryFeeFree
                  : formatInrFromPaise(order.deliveryFeePaise),
            ),
            const Divider(height: 20),
            _TotalRow(
              key: const Key('order_grand_total_row'),
              label: l10n.orderGrandTotalLabel,
              value: formatInrFromPaise(order.totalPaise),
              emphasized: true,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPrimaryActions(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order, {
    required bool isMutating,
  }) {
    if (order.isPlaced) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.orderPrepTimeHeading,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            children: [15, 30, 45].map((minutes) {
              return ChoiceChip(
                key: Key('detail_prep_chip_$minutes'),
                label: Text(
                  l10n.orderPrepMinutesChip(minutes),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                selected: _selectedPrepMinutes == minutes,
                onSelected: isMutating
                    ? null
                    : (_) => setState(() => _selectedPrepMinutes = minutes),
              );
            }).toList(),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            key: const Key('detail_accept_order_button'),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF15803D),
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(56),
            ),
            onPressed: isMutating ? null : () => _acceptOrder(order),
            icon: const Icon(Icons.check_circle),
            label: Text(l10n.orderAcceptButton),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            key: const Key('detail_reject_order_button'),
            style: OutlinedButton.styleFrom(
              foregroundColor: Colors.red.shade700,
              side: BorderSide(color: Colors.red.shade700),
              minimumSize: const Size.fromHeight(52),
            ),
            onPressed: isMutating ? null : () => _rejectOrder(order),
            icon: const Icon(Icons.cancel_outlined),
            label: Text(l10n.orderRejectButton),
          ),
        ],
      );
    }

    if (order.isAccepted) {
      return FilledButton.icon(
        key: const Key('detail_mark_ready_button'),
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF15803D),
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(56),
        ),
        onPressed: isMutating ? null : () => _transition(order.id, 'READY'),
        icon: const Icon(Icons.inventory_2),
        label: Text(l10n.orderMarkReadyButton),
      );
    }

    if (order.isReady && order.isPickup) {
      return FilledButton.icon(
        key: const Key('detail_mark_picked_up_button'),
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF15803D),
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(56),
        ),
        onPressed: isMutating ? null : () => _transition(order.id, 'DELIVERED'),
        icon: const Icon(Icons.task_alt),
        label: Text(l10n.orderMarkPickedUpButton),
      );
    }

    if (order.isReady && order.isDelivery) {
      return FilledButton.icon(
        key: const Key('detail_out_for_delivery_button'),
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF0F766E),
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(56),
        ),
        onPressed: isMutating
            ? null
            : () => _transition(order.id, 'OUT_FOR_DELIVERY'),
        icon: const Icon(Icons.delivery_dining),
        label: Text(l10n.orderOutForDeliveryButton),
      );
    }

    if (order.isOutForDelivery) {
      return FilledButton.icon(
        key: const Key('detail_mark_delivered_button'),
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xFF15803D),
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(56),
        ),
        onPressed: isMutating ? null : () => _transition(order.id, 'DELIVERED'),
        icon: const Icon(Icons.task_alt),
        label: Text(l10n.orderMarkDeliveredButton),
      );
    }

    return const SizedBox.shrink();
  }

  bool _canShowPaymentCard(OwnerOrderDto order) {
    return order.isAccepted ||
        order.isReady ||
        order.isOutForDelivery ||
        order.status == 'DELIVERED';
  }

  Widget _buildPaymentCard(
    BuildContext context,
    AppLocalizations l10n,
    OwnerOrderDto order, {
    required bool isMutating,
  }) {
    if (order.isPaid) {
      return Container(
        key: const Key('order_payment_confirmed_banner'),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFDCFCE7),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFF15803D)),
        ),
        child: Row(
          children: [
            const Icon(Icons.verified, color: Color(0xFF15803D)),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                l10n.orderPaymentConfirmedSummary(
                  order.paymentMethod == 'UPI_DIRECT'
                      ? l10n.orderPaymentUpiLabel
                      : l10n.orderPaymentCashLabel,
                ),
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF14532D),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Card(
      key: const Key('order_payment_pending_card'),
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l10n.orderPaymentHeading,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              l10n.orderPaymentUpiVerifyReminder,
              style: const TextStyle(
                fontSize: 15,
                color: Color(0xFF92400E),
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.tonalIcon(
                    key: const Key('detail_mark_paid_cash_button'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(50),
                    ),
                    onPressed: isMutating
                        ? null
                        : () => _markPaymentReceived(order.id, 'CASH'),
                    icon: const Icon(Icons.payments_outlined),
                    label: Text(l10n.orderMarkPaidCashButton),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton.icon(
                    key: const Key('detail_mark_paid_upi_button'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(50),
                    ),
                    onPressed: isMutating
                        ? null
                        : () => _markPaymentReceived(order.id, 'UPI_DIRECT'),
                    icon: const Icon(Icons.qr_code),
                    label: Text(l10n.orderMarkPaidUpiButton),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _acceptOrder(OwnerOrderDto order) async {
    final l10n = AppLocalizations.of(context)!;
    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: order.id,
            reason: 'ACCEPTED',
          ),
    );
    final res = await ref.read(ordersControllerProvider.notifier).acceptOrder(
          orderId: order.id,
          estimatedReadyMinutes: _selectedPrepMinutes,
        );
    if (!mounted) return;
    _handleResultFeedback(res, l10n);
  }

  Future<void> _rejectOrder(OwnerOrderDto order) async {
    final l10n = AppLocalizations.of(context)!;
    unawaited(
      ref.read(alertHealthControllerProvider.notifier).stopAlarm(
            orderId: order.id,
            reason: 'REJECT_FLOW_OPENED',
          ),
    );
    final reason = await showRejectOrderReasonDialog(context);
    if (!mounted || reason == null) return;
    final res = await ref.read(ordersControllerProvider.notifier).rejectOrder(
          orderId: order.id,
          reason: reason,
        );
    if (!mounted) return;
    _handleResultFeedback(res, l10n);
  }

  void _showToast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _markItemUnavailable(
    OwnerOrderDto order,
    OwnerOrderItemDto item,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    final res =
        await ref.read(ordersControllerProvider.notifier).markItemUnavailable(
              order: order,
              orderItemId: item.id,
            );
    if (!mounted) return;
    if (res.isSuccess) {
      _showToast(l10n.orderItemUpdatedNotified);
      return;
    }
    _handleResultFeedback(res, l10n);
  }

  Future<void> _reduceItemQuantity(
    OwnerOrderDto order,
    OwnerOrderItemDto item,
    int newQuantity,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    final res =
        await ref.read(ordersControllerProvider.notifier).reduceItemQuantity(
              order: order,
              orderItemId: item.id,
              newQuantity: newQuantity,
            );
    if (!mounted) return;
    if (res.isSuccess) {
      _showToast(l10n.orderItemUpdatedNotified);
      return;
    }
    _handleResultFeedback(res, l10n);
  }

  Future<void> _transition(String orderId, String toStatus) async {
    final l10n = AppLocalizations.of(context)!;
    final res =
        await ref.read(ordersControllerProvider.notifier).transitionStatus(
              orderId: orderId,
              toStatus: toStatus,
            );
    if (!mounted) return;
    _handleResultFeedback(res, l10n);
  }

  Future<void> _markPaymentReceived(String orderId, String method) async {
    final l10n = AppLocalizations.of(context)!;
    final res =
        await ref.read(ordersControllerProvider.notifier).markPaymentReceived(
              orderId: orderId,
              method: method,
            );
    if (!mounted) return;
    if (res.isSuccess) {
      _showToast(l10n.orderPaymentRecordedToast);
      return;
    }
    _handleResultFeedback(res, l10n);
  }

  Future<void> _shareDeliveryLink(
    OwnerOrderDto order,
    DeliveryHelperLinkDto link,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    final message = l10n.orderDeliveryShareMessage(
      order.orderNumber,
      formatInrFromPaise(order.totalPaise),
      link.fullUrl,
    );
    final launched = await ref.read(orderShareServiceProvider).shareText(
          text: message,
          subject: l10n.orderDetailTitle(order.orderNumber),
        );
    if (!mounted) return;
    if (!launched) {
      _showToast(l10n.orderDeliveryLinkCopiedToast);
    }
  }

  void _handleResultFeedback(OrderActionResult res, AppLocalizations l10n) {
    if (res.isSuccess) {
      setState(() => _conflictNotice = null);
      return;
    }
    if (res.outcome == OrderActionOutcome.alreadyHandled) {
      setState(() => _conflictNotice = l10n.orderAlreadyHandledMessage);
      return;
    }
    if (res.outcome == OrderActionOutcome.allItemsRemovedBlocked) {
      _showToast(l10n.orderCannotRemoveAllItemsError);
      return;
    }
    if (res.outcome == OrderActionOutcome.offlineError) {
      _showToast(l10n.orderRequiresInternetError);
      return;
    }
    _showToast(res.message ?? l10n.genericErrorTryAgain);
  }
}

class _TotalRow extends StatelessWidget {
  const _TotalRow({
    super.key,
    required this.label,
    required this.value,
    this.emphasized = false,
  });

  final String label;
  final String value;
  final bool emphasized;

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(
      fontSize: emphasized ? 19 : 16,
      fontWeight: emphasized ? FontWeight.w800 : FontWeight.w500,
    );
    return Row(
      children: [
        Expanded(child: Text(label, style: style)),
        Text(value, style: style),
      ],
    );
  }
}
