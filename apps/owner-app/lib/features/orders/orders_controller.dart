import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/alerts/alert_health_controller.dart';
import '../../core/alerts/order_alarm_bridge.dart';
import '../../core/alerts/order_alarm_models.dart';
import '../../core/db/owner_database.dart';
import '../../core/formatters/indian_formatters.dart';
import '../../core/logging/safe_logger.dart';
import '../../core/models/owner_models.dart';
import '../../core/network/owner_api_client.dart';

enum OrderActionOutcome {
  success,
  alreadyHandled,
  allItemsRemovedBlocked,
  offlineError,
  error,
}

@immutable
class OrderActionResult {
  const OrderActionResult({
    required this.outcome,
    this.order,
    this.deliveryLink,
    this.message,
  });

  final OrderActionOutcome outcome;
  final OwnerOrderDto? order;
  final DeliveryHelperLinkDto? deliveryLink;
  final String? message;

  bool get isSuccess => outcome == OrderActionOutcome.success;
}

@immutable
class OrdersState {
  const OrdersState({
    this.storeId,
    this.orders = const [],
    this.isLoading = false,
    this.isMutating = false,
    this.errorMessage,
    this.deliveryLinksByOrderId = const {},
  });

  final String? storeId;
  final List<OwnerOrderDto> orders;
  final bool isLoading;
  final bool isMutating;
  final String? errorMessage;
  final Map<String, DeliveryHelperLinkDto> deliveryLinksByOrderId;

  List<OwnerOrderDto> get newOrders =>
      orders.where((o) => o.isPlaced).toList();

  List<OwnerOrderDto> get inProgressOrders => orders
      .where((o) => o.isAccepted || o.isReady || o.isOutForDelivery)
      .toList();

  List<OwnerOrderDto> get completedOrders =>
      orders.where((o) => o.isTerminal).toList();

  int get newOrderCount => newOrders.length;

  OwnerOrderDto? findById(String orderId) {
    for (final order in orders) {
      if (order.id == orderId) {
        return order;
      }
    }
    return null;
  }

  OrdersState copyWith({
    String? storeId,
    List<OwnerOrderDto>? orders,
    bool? isLoading,
    bool? isMutating,
    String? errorMessage,
    bool clearError = false,
    Map<String, DeliveryHelperLinkDto>? deliveryLinksByOrderId,
  }) {
    return OrdersState(
      storeId: storeId ?? this.storeId,
      orders: orders ?? this.orders,
      isLoading: isLoading ?? this.isLoading,
      isMutating: isMutating ?? this.isMutating,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      deliveryLinksByOrderId:
          deliveryLinksByOrderId ?? this.deliveryLinksByOrderId,
    );
  }
}

class OrdersController extends StateNotifier<OrdersState> {
  OrdersController({
    required OwnerApiGateway api,
    required OwnerDatabase database,
    required OrderAlarmBridge alarmBridge,
    required SafeLogger logger,
    String? storeId,
    Duration? pollInterval,
  })  : _api = api,
        _db = database,
        _alarmBridge = alarmBridge,
        _logger = logger,
        _pollInterval = pollInterval,
        super(OrdersState(storeId: storeId)) {
    if (storeId != null && storeId.isNotEmpty) {
      _attachStore(storeId);
    }
    _alarmSub = _alarmBridge.incomingOrderAlerts.listen(_handleIncomingAlert);
  }

  final OwnerApiGateway _api;
  final OwnerDatabase _db;
  final OrderAlarmBridge _alarmBridge;
  final SafeLogger _logger;
  final Duration? _pollInterval;

  StreamSubscription<OrderAlarmPayload>? _alarmSub;
  Timer? _pollTimer;
  final Set<String> _knownOrderIds = <String>{};
  bool _hasSeededKnownOrders = false;
  bool _pollInFlight = false;

  void _attachStore(String storeId) {
    unawaited(_bootstrapStoreOrders(storeId));
  }

  Future<void> _bootstrapStoreOrders(String storeId) async {
    await _reloadFromLocalDb(storeId);
    for (final existing in state.orders) {
      _knownOrderIds.add(existing.id);
    }
    await refreshOrders(silent: false, triggerAlertForNewPlaced: false);
    if (!mounted) return;
    _hasSeededKnownOrders = true;
    final interval = _pollInterval;
    if (interval != null && interval > Duration.zero && _pollTimer == null) {
      _pollTimer = Timer.periodic(interval, (_) {
        unawaited(_pollForNewOrders());
      });
    }
  }

  Future<void> _pollForNewOrders() async {
    if (!mounted || _pollInFlight || state.isMutating) {
      return;
    }
    _pollInFlight = true;
    try {
      await refreshOrders(silent: true, triggerAlertForNewPlaced: true);
    } finally {
      _pollInFlight = false;
    }
  }

  Future<void> _reloadFromLocalDb(String storeId) async {
    final rows = await _db.listOrdersToday(storeId);
    if (!mounted) return;
    final decoded = rows.map(_db.decodeOrderRow).toList();
    state = state.copyWith(orders: decoded);
  }

  void _handleIncomingAlert(OrderAlarmPayload payload) {
    if (payload.orderId == AlertHealthController.testOrderId) {
      return;
    }
    _knownOrderIds.add(payload.orderId);
    unawaited(refreshOrders(silent: true, triggerAlertForNewPlaced: false));
  }

  Future<void> refreshOrders({
    bool silent = false,
    bool triggerAlertForNewPlaced = false,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty || !mounted) {
      return;
    }
    if (!silent) {
      state = state.copyWith(isLoading: true, clearError: true);
    }
    try {
      final page = await _api.listOrders(
        dateIst: istDateYyyyMmDd(),
        limit: 50,
      );
      final newlyPlaced = <OwnerOrderDto>[];
      for (final order in page.orders) {
        if (triggerAlertForNewPlaced &&
            _hasSeededKnownOrders &&
            order.isPlaced &&
            !_knownOrderIds.contains(order.id)) {
          newlyPlaced.add(order);
        }
        _knownOrderIds.add(order.id);
      }

      await _db.upsertOrdersToday(storeId, page.orders);
      await _reloadFromLocalDb(storeId);
      if (!mounted) return;
      if (!silent) {
        state = state.copyWith(isLoading: false);
      }

      if (newlyPlaced.isNotEmpty) {
        final newest = newlyPlaced.first;
        unawaited(
          _alarmBridge.startAlarm(
            OrderAlarmPayload(
              orderId: newest.id,
              orderNumber: newest.orderNumber,
              totalPaise: newest.totalPaise,
              storeId: storeId,
            ),
          ),
        );
      }
    } on OwnerApiException catch (err) {
      _logger.warn('Failed to refresh owner orders', {
        'code': err.code,
        'status': err.statusCode,
      });
      if (!mounted) return;
      if (!silent) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: err.message,
        );
      }
    } catch (_) {
      if (!mounted) return;
      if (!silent) {
        state = state.copyWith(isLoading: false);
      }
    }
  }

  Future<OwnerOrderDto?> loadOrderDetail(String orderId) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return state.findById(orderId);
    }
    try {
      final detail = await _api.getOrderDetail(orderId);
      final merged = await _db.upsertOrderMerged(storeId, detail);
      await _reloadFromLocalDb(storeId);
      return merged;
    } on OwnerApiException catch (err) {
      _logger.warn('Could not load order detail from server; using cache', {
        'orderId': orderId,
        'code': err.code,
      });
      return state.findById(orderId);
    } catch (_) {
      return state.findById(orderId);
    }
  }

  Future<OrderActionResult> acceptOrder({
    required String orderId,
    required int estimatedReadyMinutes,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }

    // Silence the looping shop bell immediately on owner tap
    unawaited(_alarmBridge.stopAlarm(orderId: orderId, reason: 'ACCEPTED'));

    state = state.copyWith(isMutating: true, clearError: true);
    try {
      final updated = await _api.acceptOrder(
        orderId: orderId,
        estimatedReadyMinutes: estimatedReadyMinutes,
      );
      final merged = await _db.upsertOrderMerged(storeId, updated);
      await _reloadFromLocalDb(storeId);
      if (!mounted) {
        return OrderActionResult(
          outcome: OrderActionOutcome.success,
          order: merged,
        );
      }
      state = state.copyWith(isMutating: false);
      return OrderActionResult(
        outcome: OrderActionOutcome.success,
        order: merged,
      );
    } on OwnerApiException catch (err) {
      return _handleMutationError(orderId, err);
    } catch (_) {
      if (mounted) state = state.copyWith(isMutating: false);
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }
  }

  Future<OrderActionResult> rejectOrder({
    required String orderId,
    required String reason,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }

    // Silence the looping shop bell immediately on owner tap
    unawaited(_alarmBridge.stopAlarm(orderId: orderId, reason: 'REJECTED'));

    state = state.copyWith(isMutating: true, clearError: true);
    try {
      final updated = await _api.rejectOrder(
        orderId: orderId,
        reason: reason,
      );
      final merged = await _db.upsertOrderMerged(storeId, updated);
      await _reloadFromLocalDb(storeId);
      if (!mounted) {
        return OrderActionResult(
          outcome: OrderActionOutcome.success,
          order: merged,
        );
      }
      state = state.copyWith(isMutating: false);
      return OrderActionResult(
        outcome: OrderActionOutcome.success,
        order: merged,
      );
    } on OwnerApiException catch (err) {
      return _handleMutationError(orderId, err);
    } catch (_) {
      if (mounted) state = state.copyWith(isMutating: false);
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }
  }

  Future<OrderActionResult> markItemUnavailable({
    required OwnerOrderDto order,
    required String orderItemId,
  }) async {
    final activeItems = order.typedItems.where((i) => !i.isRemoved).toList();
    if (activeItems.length <= 1 &&
        activeItems.any((i) => i.id == orderItemId)) {
      return const OrderActionResult(
        outcome: OrderActionOutcome.allItemsRemovedBlocked,
      );
    }

    return _editOrderItems(
      orderId: order.id,
      updates: [
        OrderItemEditPatch(
          orderItemId: orderItemId,
          status: 'UNAVAILABLE_REMOVED',
          quantity: 0,
        ),
      ],
    );
  }

  Future<OrderActionResult> reduceItemQuantity({
    required OwnerOrderDto order,
    required String orderItemId,
    required int newQuantity,
  }) async {
    if (newQuantity < 1) {
      return markItemUnavailable(order: order, orderItemId: orderItemId);
    }
    return _editOrderItems(
      orderId: order.id,
      updates: [
        OrderItemEditPatch(
          orderItemId: orderItemId,
          status: 'QUANTITY_ADJUSTED',
          quantity: newQuantity,
        ),
      ],
    );
  }

  Future<OrderActionResult> _editOrderItems({
    required String orderId,
    required List<OrderItemEditPatch> updates,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }

    state = state.copyWith(isMutating: true, clearError: true);
    try {
      final result = await _api.editOrderItems(
        orderId: orderId,
        updates: updates,
      );
      final merged = await _db.upsertOrderMerged(storeId, result.order);
      await _reloadFromLocalDb(storeId);
      if (mounted) {
        state = state.copyWith(isMutating: false);
      }
      return OrderActionResult(
        outcome: OrderActionOutcome.success,
        order: merged,
      );
    } on OwnerApiException catch (err) {
      if (err.code == 'ALL_ITEMS_REMOVED') {
        if (mounted) state = state.copyWith(isMutating: false);
        return OrderActionResult(
          outcome: OrderActionOutcome.allItemsRemovedBlocked,
          message: err.message,
        );
      }
      return _handleMutationError(orderId, err);
    } catch (_) {
      if (mounted) state = state.copyWith(isMutating: false);
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }
  }

  Future<OrderActionResult> transitionStatus({
    required String orderId,
    required String toStatus,
    String? reason,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }

    state = state.copyWith(isMutating: true, clearError: true);
    try {
      final result = await _api.transitionOrderStatus(
        orderId: orderId,
        toStatus: toStatus,
        reason: reason,
      );
      final merged = await _db.upsertOrderMerged(storeId, result.order);
      await _reloadFromLocalDb(storeId);
      if (mounted) {
        final nextLinks =
            Map<String, DeliveryHelperLinkDto>.from(state.deliveryLinksByOrderId);
        if (result.deliveryLink != null) {
          nextLinks[orderId] = result.deliveryLink!;
        } else if (toStatus == 'DELIVERED' || toStatus == 'CANCELLED') {
          nextLinks.remove(orderId);
        }
        state = state.copyWith(
          isMutating: false,
          deliveryLinksByOrderId: nextLinks,
        );
      }
      return OrderActionResult(
        outcome: OrderActionOutcome.success,
        order: merged,
        deliveryLink: result.deliveryLink,
      );
    } on OwnerApiException catch (err) {
      return _handleMutationError(orderId, err);
    } catch (_) {
      if (mounted) state = state.copyWith(isMutating: false);
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }
  }

  Future<OrderActionResult> markPaymentReceived({
    required String orderId,
    required String method,
  }) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }

    state = state.copyWith(isMutating: true, clearError: true);
    try {
      final result = await _api.markPaymentReceived(
        orderId: orderId,
        method: method,
      );
      final merged = await _db.upsertOrderMerged(storeId, result.order);
      await _reloadFromLocalDb(storeId);
      if (mounted) {
        state = state.copyWith(isMutating: false);
      }
      return OrderActionResult(
        outcome: OrderActionOutcome.success,
        order: merged,
      );
    } on OwnerApiException catch (err) {
      return _handleMutationError(orderId, err);
    } catch (_) {
      if (mounted) state = state.copyWith(isMutating: false);
      return const OrderActionResult(outcome: OrderActionOutcome.error);
    }
  }

  Future<OrderActionResult> _handleMutationError(
    String orderId,
    OwnerApiException err,
  ) async {
    _logger.warn('Order action failed', {
      'orderId': orderId,
      'status': err.statusCode,
      'code': err.code,
    });
    if (err.statusCode == 409 || err.code == 'ORDER_ALREADY_HANDLED') {
      final refreshed = await loadOrderDetail(orderId);
      if (mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return OrderActionResult(
        outcome: OrderActionOutcome.alreadyHandled,
        order: refreshed,
        message: err.message,
      );
    }
    if (err.isNetworkError) {
      if (mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return OrderActionResult(
        outcome: OrderActionOutcome.offlineError,
        message: err.message,
      );
    }
    if (mounted) {
      state = state.copyWith(isMutating: false, errorMessage: err.message);
    }
    return OrderActionResult(
      outcome: OrderActionOutcome.error,
      message: err.message,
    );
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _pollTimer = null;
    unawaited(_alarmSub?.cancel());
    super.dispose();
  }
}
