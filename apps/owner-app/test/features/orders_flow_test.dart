import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/app.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_models.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/network/owner_api_client.dart';
import 'package:paramkirana_owner/core/providers/app_providers.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';

import '../test_fakes.dart';

InMemoryTokenStorage _authenticatedOwnerStorage() {
  return InMemoryTokenStorage(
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
}

void main() {
  testWidgets(
      'Home toggles Online/Shop Closed, groups orders, and silences alarm on Accept from overlay',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();
    final shareService = FakeOrderShareService();

    final newOrder = sampleOwnerOrder(
      id: 'ord-new-1',
      orderNumber: 'PK-1001',
      status: 'PLACED',
    );
    final completedOrder = sampleOwnerOrder(
      id: 'ord-done-1',
      orderNumber: 'PK-0999',
      status: 'DELIVERED',
      paymentStatus: 'RECEIVED',
    );
    api.ordersById[newOrder.id] = newOrder;
    api.ordersById[completedOrder.id] = completedOrder;

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
            orderShareServiceProvider.overrideWithValue(shareService),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    // Online -> Shop Closed toggle updates backend
    expect(find.text('Online'), findsOneWidget);
    await tester.tap(find.byKey(const Key('home_shop_open_toggle')));
    await tester.pumpAndSettle();
    expect(api.storePatches.last['isOpenNow'], isFalse);
    expect(find.text('Shop Closed'), findsOneWidget);

    // Grouped inbox sections
    expect(find.byKey(const Key('orders_section_new')), findsOneWidget);
    expect(find.byKey(const Key('orders_section_completed')), findsOneWidget);
    expect(find.text('#PK-1001'), findsOneWidget);

    // Incoming native alarm triggers urgent alert overlay
    alarmBridge.emitIncomingAlert(
      const OrderAlarmPayload(
        orderId: 'ord-new-1',
        orderNumber: 'PK-1001',
        totalPaise: 19800,
        storeId: 'store-1',
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('incoming_order_alert_overlay')),
      findsOneWidget,
    );

    // Selecting 15 min & tapping Accept silences OrderAlarmService & accepts order
    await tester.tap(find.byKey(const Key('incoming_alert_prep_15')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('incoming_alert_accept_button')));
    await tester.pumpAndSettle();

      expect(alarmBridge.stoppedOrderIds, contains('ord-new-1'));
      expect(api.acceptOrderCalls, hasLength(1));
      expect(api.acceptOrderCalls.first['estimatedReadyMinutes'], 15);
      expect(find.byKey(const Key('incoming_order_alert_overlay')), findsNothing);
      expect(find.byKey(const Key('orders_section_in_progress')), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Order detail handles Reject with reason picker and 409 already handled gracefully',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();

    final orderA = sampleOwnerOrder(
      id: 'ord-reject',
      orderNumber: 'PK-2001',
      status: 'PLACED',
    );
    final orderB = sampleOwnerOrder(
      id: 'ord-conflict',
      orderNumber: 'PK-2002',
      status: 'PLACED',
    );
    api.ordersById[orderA.id] = orderA;
    api.ordersById[orderB.id] = orderB;
    api.onAcceptOrder = (orderId, _) async {
      if (orderId == 'ord-conflict') {
        api.ordersById[orderId] = orderB.copyWith(status: 'ACCEPTED');
        throw const OwnerApiException(
          message: 'Order already handled on another device',
          statusCode: 409,
          code: 'ORDER_ALREADY_HANDLED',
        );
      }
      return orderA.copyWith(status: 'ACCEPTED');
    };

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    // Reject flow
    await tester.tap(find.byKey(const Key('order_card_ord-reject')));
    await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.byKey(const Key('detail_reject_order_button')),
        200,
      );
      await tester.ensureVisible(
        find.byKey(const Key('detail_reject_order_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('detail_reject_order_button')));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('reject_reason_out_of_stock')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('reject_reason_confirm_button')));
      await tester.pumpAndSettle();

      expect(api.rejectOrderCalls, hasLength(1));
      expect(api.rejectOrderCalls.first['reason'], 'Item out of stock');
      expect(alarmBridge.stoppedOrderIds, contains('ord-reject'));
      await tester.scrollUntilVisible(find.text('REJECTED'), -200);
      expect(find.text('REJECTED'), findsOneWidget);

      // Go back and test 409 conflict on Accept
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('order_card_ord-conflict')));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.byKey(const Key('detail_accept_order_button')),
        200,
      );
      await tester.ensureVisible(
        find.byKey(const Key('detail_accept_order_button')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('detail_accept_order_button')));
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.byKey(const Key('order_conflict_banner')),
        -200,
      );
      expect(find.byKey(const Key('order_conflict_banner')), findsOneWidget);
      expect(find.text('ACCEPTED'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Accepted order edits unavailable item with total recalculation and completes Pickup + Payment flow',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();

    final pickupOrder = sampleOwnerOrder(
      id: 'ord-pickup',
      orderNumber: 'PK-3001',
      status: 'ACCEPTED',
      fulfillmentType: 'PICKUP',
      pickupCode: '4821',
    );
    api.ordersById[pickupOrder.id] = pickupOrder;

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('order_card_ord-pickup')));
    await tester.pumpAndSettle();

    // Initial total: ₹28 + ₹170 = ₹198
    expect(find.text('₹198'), findsWidgets);

    // Uncheck Tata Salt (₹28) -> total updates to ₹170 and customer notified
    await tester.scrollUntilVisible(
      find.byKey(const Key('order_item_checkbox_oi-1')),
      200,
    );
    await tester.tap(find.byKey(const Key('order_item_checkbox_oi-1')));
    await tester.pumpAndSettle();

    expect(api.editOrderItemsCalls, hasLength(1));
    expect(find.text('Unavailable (removed)'), findsOneWidget);
    expect(find.text('₹170'), findsWidgets);

    // Trying to remove the last remaining item is blocked cleanly
    await tester.tap(find.byKey(const Key('order_item_checkbox_oi-2')));
    await tester.pumpAndSettle();
    expect(api.editOrderItemsCalls, hasLength(1));
    expect(find.textContaining('cannot remove all items'), findsOneWidget);

    // Mark Ready -> displays 4-digit pickup code 4821
    await tester.scrollUntilVisible(
      find.byKey(const Key('detail_mark_ready_button')),
      200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('detail_mark_ready_button')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('detail_mark_ready_button')));
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      find.byKey(const Key('order_pickup_code_card')),
      -200,
    );
    expect(find.byKey(const Key('order_pickup_code_card')), findsOneWidget);
    expect(find.text('4821'), findsOneWidget);

    // Let transient SnackBar clear before tapping bottom payment button
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();

    // Confirm UPI payment (with UPI soundbox reminder visible)
    await tester.scrollUntilVisible(
      find.byKey(const Key('detail_mark_paid_upi_button')),
      200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('detail_mark_paid_upi_button')),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('UPI app or soundbox'), findsOneWidget);
    await tester.tap(find.byKey(const Key('detail_mark_paid_upi_button')));
    await tester.pumpAndSettle();
    expect(api.paymentReceivedCalls, hasLength(1));
    expect(api.paymentReceivedCalls.first['method'], 'UPI_DIRECT');
    expect(
      find.byKey(const Key('order_payment_confirmed_banner')),
      findsOneWidget,
    );

    // Mark Picked Up -> DELIVERED
    await tester.scrollUntilVisible(
      find.byKey(const Key('detail_mark_picked_up_button')),
      -200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('detail_mark_picked_up_button')),
    );
    await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('detail_mark_picked_up_button')));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(find.text('DELIVERED'), -200);
      expect(find.text('DELIVERED'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Delivery order transitions READY -> OUT_FOR_DELIVERY, shares /d/<token> link, and marks DELIVERED',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();
    final shareService = FakeOrderShareService();

    final deliveryOrder = sampleOwnerOrder(
      id: 'ord-delivery',
      orderNumber: 'PK-4001',
      status: 'READY',
      fulfillmentType: 'DELIVERY',
      deliveryFeePaise: 2000,
      pickupCode: null,
      addressSnapshot: const {
        'addressLine': '45, 4th Cross, Jayanagar',
        'landmark': 'Near Ganesha Temple',
        'pincode': '560041',
      },
    );
    api.ordersById[deliveryOrder.id] = deliveryOrder;

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
            orderShareServiceProvider.overrideWithValue(shareService),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('order_card_ord-delivery')));
    await tester.pumpAndSettle();

    // Address + landmark displayed
    expect(find.text('45, 4th Cross, Jayanagar'), findsOneWidget);
    expect(find.text('Landmark: Near Ganesha Temple'), findsOneWidget);

    // Transition READY -> OUT_FOR_DELIVERY
    await tester.scrollUntilVisible(
      find.byKey(const Key('detail_out_for_delivery_button')),
      200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('detail_out_for_delivery_button')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('detail_out_for_delivery_button')));
    await tester.pumpAndSettle();

    // Delivery helper link card appears & tapping Share sends /d/<token>
    await tester.scrollUntilVisible(
      find.byKey(const Key('order_send_delivery_link_button')),
      -200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('order_send_delivery_link_button')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('order_send_delivery_link_button')));
    await tester.pumpAndSettle();

    expect(shareService.sharedMessages, hasLength(1));
    expect(
      shareService.sharedMessages.first.text,
      contains('https://paramkirana.in/d/signed-delivery-token-abc'),
    );

    // Let transient SnackBar clear before tapping Mark Delivered
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();

    // Mark Delivered completes delivery order
    await tester.scrollUntilVisible(
      find.byKey(const Key('detail_mark_delivered_button')),
      200,
    );
    await tester.ensureVisible(
      find.byKey(const Key('detail_mark_delivered_button')),
    );
    await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('detail_mark_delivered_button')));
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(find.text('DELIVERED'), -200);
      expect(find.text('DELIVERED'), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Incoming alert overlay Reject dispatches rejectOrder after silencing alarm and Accept surfaces 409 SnackBar',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: false);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();

    final rejectableOrder = sampleOwnerOrder(
      id: 'ord-overlay-reject',
      orderNumber: 'PK-4001',
      status: 'PLACED',
    );
    final conflictOrder = sampleOwnerOrder(
      id: 'ord-overlay-conflict',
      orderNumber: 'PK-4002',
      status: 'PLACED',
    );
    api.ordersById[rejectableOrder.id] = rejectableOrder;
    api.ordersById[conflictOrder.id] = conflictOrder;
    api.onAcceptOrder = (orderId, _) async {
      if (orderId == 'ord-overlay-conflict') {
        api.ordersById[orderId] = conflictOrder.copyWith(status: 'ACCEPTED');
        throw const OwnerApiException(
          message: 'Order already handled on another device',
          statusCode: 409,
          code: 'ORDER_ALREADY_HANDLED',
        );
      }
      return rejectableOrder.copyWith(status: 'ACCEPTED');
    };

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Trigger incoming alert and tap Reject — overlay unmounts immediately on stopAlarm
      // while the reject reason dialog stays open; confirming MUST still call rejectOrder().
      alarmBridge.emitIncomingAlert(
        const OrderAlarmPayload(
          orderId: 'ord-overlay-reject',
          orderNumber: 'PK-4001',
          totalPaise: 19800,
          storeId: 'store-1',
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('incoming_order_alert_overlay')),
        findsOneWidget,
      );

      await tester.tap(find.byKey(const Key('incoming_alert_reject_button')));
      await tester.pumpAndSettle();

      expect(alarmBridge.stoppedOrderIds, contains('ord-overlay-reject'));
      expect(find.byKey(const Key('incoming_order_alert_overlay')), findsNothing);

      await tester.tap(find.byKey(const Key('reject_reason_out_of_stock')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('reject_reason_confirm_button')));
      await tester.pumpAndSettle();

      expect(api.rejectOrderCalls, hasLength(1));
      expect(api.rejectOrderCalls.first['orderId'], 'ord-overlay-reject');
      expect(api.rejectOrderCalls.first['reason'], 'Item out of stock');

      // Now test Accept returning 409 from overlay — SnackBar must still appear on OwnerHomeShell
      alarmBridge.emitIncomingAlert(
        const OrderAlarmPayload(
          orderId: 'ord-overlay-conflict',
          orderNumber: 'PK-4002',
          totalPaise: 19800,
          storeId: 'store-1',
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('incoming_alert_accept_button')));
      await tester.pumpAndSettle();

      expect(alarmBridge.stoppedOrderIds, contains('ord-overlay-conflict'));
      expect(api.acceptOrderCalls, hasLength(1));
      expect(find.byType(SnackBar), findsOneWidget);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });

  testWidgets(
      'Foreground order poll rings shop bell for newly placed orders without ringing pre-existing ones',
      (tester) async {
    final db = OwnerDatabase(openInMemoryDatabaseConnection());
    final connectivity = ManualConnectivityMonitor(initialOnline: true);
    final api = FakeOwnerApiGateway();
    final alarmBridge = FakeOrderAlarmBridge();

    final existingOrder = sampleOwnerOrder(
      id: 'ord-existing-1',
      orderNumber: 'PK-5001',
      status: 'PLACED',
    );
    api.ordersById[existingOrder.id] = existingOrder;

    try {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ownerApiProvider.overrideWithValue(api),
            tokenStorageProvider
                .overrideWithValue(_authenticatedOwnerStorage()),
            ownerDatabaseProvider.overrideWithValue(db),
            connectivityMonitorProvider.overrideWithValue(connectivity),
            orderAlarmBridgeProvider.overrideWithValue(alarmBridge),
          ],
          child: const ParamKiranaOwnerApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Pre-existing PLACED order on initial boot must NOT trigger a spurious alarm
      expect(alarmBridge.startedAlarms, isEmpty);

      // Customer places a brand-new order on the storefront
      final brandNewOrder = sampleOwnerOrder(
        id: 'ord-brand-new-2',
        orderNumber: 'PK-5002',
        status: 'PLACED',
      );
      api.ordersById[brandNewOrder.id] = brandNewOrder;

      // Advance past the 4-second foreground poll interval
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();

      expect(alarmBridge.startedAlarms, hasLength(1));
      expect(alarmBridge.startedAlarms.first.orderId, 'ord-brand-new-2');
      expect(alarmBridge.startedAlarms.first.orderNumber, 'PK-5002');
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      alarmBridge.dispose();
      await connectivity.dispose();
      await db.close();
    }
  });
}
