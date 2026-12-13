import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/core/db/database_connection.dart';
import 'package:paramkirana_owner/core/db/owner_database.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/network/owner_api_client.dart';
import 'package:paramkirana_owner/core/sync/connectivity_monitor.dart';
import 'package:paramkirana_owner/core/sync/offline_sync_engine.dart';

import '../test_fakes.dart';

void main() {
  late OwnerDatabase db;
  late ManualConnectivityMonitor connectivity;
  late FakeOwnerApiGateway api;
  late DateTime nowUtc;
  late OfflineSyncEngine engine;

  setUp(() {
    db = OwnerDatabase(openInMemoryDatabaseConnection());
    connectivity = ManualConnectivityMonitor(initialOnline: true);
    api = FakeOwnerApiGateway();
    nowUtc = DateTime.utc(2026, 12, 13, 6, 0, 0);
    engine = OfflineSyncEngine(
      database: db,
      api: api,
      connectivity: connectivity,
      clock: () => nowUtc,
    );
  });

  tearDown(() async {
    await engine.stopAutoSync();
    await connectivity.dispose();
    await db.close();
  });

  group('Offline FIFO mutation queue & retry', () {
    test('queues offline mutations optimistically and drains FIFO when online',
        () async {
      const storeId = 'store-a';
      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(
          id: 'sp-1',
          storeId: storeId,
          pricePaise: 3000,
          inStock: true,
        ),
      ]);

      connectivity.setOnline(false);

      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2800,
        attemptImmediateDrain: false,
      );
      await engine.queueStockToggle(
        storeId: storeId,
        storeProductId: 'sp-1',
        inStock: false,
        attemptImmediateDrain: false,
      );

      // Local Drift row immediately shows optimistic updates.
      final optimistic = await db.getStoreProductById(storeId, 'sp-1');
      expect(optimistic?.pricePaise, 2800);
      expect(optimistic?.inStock, isFalse);
      expect(optimistic?.hasPendingMutation, isTrue);

      // Drain skips cleanly while offline.
      final offlineDrain = await engine.drainMutationQueue(storeId);
      expect(offlineDrain.skippedOffline, isTrue);
      expect(api.itemPatches, isEmpty);

      // Reconnect and drain FIFO.
      connectivity.setOnline(true);
      api.onUpdateStoreItem = (id, patch) async {
        final current = await db.getStoreProductById(storeId, id);
        return sampleStoreProduct(
          id: id,
          storeId: storeId,
          pricePaise: (patch['pricePaise'] as int?) ?? current!.pricePaise,
          inStock: (patch['inStock'] as bool?) ?? current!.inStock,
        );
      };

      final onlineDrain = await engine.drainMutationQueue(storeId);
      expect(onlineDrain.succeeded, 2);
      expect(onlineDrain.failed, 0);
      expect(api.itemPatches, hasLength(2));
      expect(api.itemPatches[0].patch, {'pricePaise': 2800});
      expect(api.itemPatches[1].patch, {'inStock': false});

      final synced = await db.getStoreProductById(storeId, 'sp-1');
      expect(synced?.hasPendingMutation, isFalse);
      expect(await db.listPendingMutations(storeId), isEmpty);
    });

    test('retries transient network errors with exponential backoff preserving FIFO',
        () async {
      const storeId = 'store-a';
      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(id: 'sp-1', storeId: storeId, pricePaise: 3000),
      ]);

      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2700,
        attemptImmediateDrain: false,
      );
      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2600,
        attemptImmediateDrain: false,
      );

      var attempts = 0;
      api.onUpdateStoreItem = (id, patch) async {
        attempts += 1;
        if (attempts == 1) {
          throw const OwnerApiException(
            message: 'Temporary outage',
            statusCode: 503,
            isNetworkError: true,
          );
        }
        return sampleStoreProduct(
          id: id,
          storeId: storeId,
          pricePaise: patch['pricePaise'] as int,
        );
      };

      // First drain hits 503 on item 1 -> schedules retry in +5s and does NOT send item 2 yet.
      final firstResult = await engine.drainMutationQueue(storeId);
      expect(firstResult.retried, 1);
      expect(firstResult.succeeded, 0);
      expect(api.itemPatches, hasLength(1));

      // Draining 2 seconds later sees item 1 still in backoff window -> nothing sent.
      nowUtc = nowUtc.add(const Duration(seconds: 2));
      final backoffDrain = await engine.drainMutationQueue(storeId);
      expect(backoffDrain.succeeded, 0);
      expect(backoffDrain.retried, 0);
      expect(api.itemPatches, hasLength(1));
      final pending = await db.listPendingMutations(storeId);
      expect(pending.first.retryCount, 1);
      expect(
        pending.first.nextRetryAt?.toUtc(),
        DateTime.utc(2026, 12, 13, 6, 0, 5),
      );

      // Advance clock past backoff window -> both mutations drain in exact FIFO order.
      nowUtc = nowUtc.add(const Duration(seconds: 4));
      final secondResult = await engine.drainMutationQueue(storeId);
      expect(secondResult.succeeded, 2);
      expect(api.itemPatches, hasLength(3));
      expect(api.itemPatches[1].patch, {'pricePaise': 2700});
      expect(api.itemPatches[2].patch, {'pricePaise': 2600});
      expect(await db.listPendingMutations(storeId), isEmpty);
    });

    test('newer mutation queued during backoff never overtakes the older one',
        () async {
      const storeId = 'store-a';
      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(id: 'sp-1', storeId: storeId, pricePaise: 3000),
      ]);

      var attempts = 0;
      api.onUpdateStoreItem = (id, patch) async {
        attempts += 1;
        if (attempts == 1) {
          throw const OwnerApiException(
            message: 'Temporary outage',
            statusCode: 503,
          );
        }
        return sampleStoreProduct(
          id: id,
          storeId: storeId,
          pricePaise: patch['pricePaise'] as int,
        );
      };

      // Mutation A fails transiently and enters its 5 s backoff window.
      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2700,
        attemptImmediateDrain: false,
      );
      await engine.drainMutationQueue(storeId);
      expect(api.itemPatches, hasLength(1));

      // Mutation B is queued AFTER A failed, so it has no nextRetryAt.
      nowUtc = nowUtc.add(const Duration(seconds: 2));
      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2600,
        attemptImmediateDrain: false,
      );

      // B must wait behind A even though B itself is "due".
      final blocked = await engine.drainMutationQueue(storeId);
      expect(blocked.succeeded, 0);
      expect(api.itemPatches, hasLength(1));

      // After A's backoff: A then B, so the newest price wins on the server.
      nowUtc = nowUtc.add(const Duration(seconds: 4));
      final drained = await engine.drainMutationQueue(storeId);
      expect(drained.succeeded, 2);
      expect(api.itemPatches[1].patch, {'pricePaise': 2700});
      expect(api.itemPatches[2].patch, {'pricePaise': 2600});

      final product = await db.getStoreProductById(storeId, 'sp-1');
      expect(product?.pricePaise, 2600);
      expect(product?.hasPendingMutation, isFalse);
    });

    test('auto-sync arms a retry timer and drains when it fires while online',
        () async {
      const storeId = 'store-a';
      final timers = <_FakeTimer>[];
      engine = OfflineSyncEngine(
        database: db,
        api: api,
        connectivity: connectivity,
        clock: () => nowUtc,
        timerFactory: (delay, callback) {
          final timer = _FakeTimer(delay, callback);
          timers.add(timer);
          return timer;
        },
      );
      engine.startAutoSync(storeId);

      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(id: 'sp-1', storeId: storeId, pricePaise: 3000),
      ]);

      var attempts = 0;
      api.onUpdateStoreItem = (id, patch) async {
        attempts += 1;
        if (attempts == 1) {
          throw const OwnerApiException(
            message: 'Temporary outage',
            statusCode: 503,
          );
        }
        return sampleStoreProduct(
          id: id,
          storeId: storeId,
          pricePaise: patch['pricePaise'] as int,
        );
      };

      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2700,
        attemptImmediateDrain: false,
      );
      await engine.drainMutationQueue(storeId);

      // A timer is armed for the head mutation's backoff (5 s), with no
      // connectivity change and no new edit needed.
      final armed = timers.where((t) => t.isActive).toList();
      expect(armed, hasLength(1));
      expect(armed.single.delay, const Duration(seconds: 5));

      // Firing the timer after the backoff window drains the queue.
      nowUtc = nowUtc.add(const Duration(seconds: 5));
      armed.single.fire();
      for (var i = 0; i < 50; i++) {
        if ((await db.listPendingMutations(storeId)).isEmpty) break;
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }

      expect(api.itemPatches, hasLength(2));
      expect(await db.listPendingMutations(storeId), isEmpty);
      expect(timers.where((t) => t.isActive), isEmpty);

      // Stopping auto-sync cancels any armed timer.
      await engine.stopAutoSync();
      expect(timers.where((t) => t.isActive), isEmpty);
    });

    test('does not arm retry timers when auto-sync is not running', () async {
      const storeId = 'store-a';
      final timers = <_FakeTimer>[];
      engine = OfflineSyncEngine(
        database: db,
        api: api,
        connectivity: connectivity,
        clock: () => nowUtc,
        timerFactory: (delay, callback) {
          final timer = _FakeTimer(delay, callback);
          timers.add(timer);
          return timer;
        },
      );
      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(id: 'sp-1', storeId: storeId),
      ]);
      api.onUpdateStoreItem = (id, patch) async {
        throw const OwnerApiException(message: 'Outage', statusCode: 503);
      };

      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2700,
        attemptImmediateDrain: false,
      );
      await engine.drainMutationQueue(storeId);

      expect(timers, isEmpty);
    });

    test('marks non-retryable 422 mutation FAILED without stalling later items',
        () async {
      const storeId = 'store-a';
      await db.upsertStoreProductsFromServer(storeId, [
        sampleStoreProduct(id: 'sp-bad', storeId: storeId),
        sampleStoreProduct(id: 'sp-good', storeId: storeId),
      ]);

      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-bad',
        pricePaise: 999999,
        attemptImmediateDrain: false,
      );
      await engine.queueStockToggle(
        storeId: storeId,
        storeProductId: 'sp-good',
        inStock: false,
        attemptImmediateDrain: false,
      );

      api.onUpdateStoreItem = (id, patch) async {
        if (id == 'sp-bad') {
          throw const OwnerApiException(
            message: 'Validation failed',
            statusCode: 422,
            code: 'INVALID_PRICE',
          );
        }
        return sampleStoreProduct(
          id: id,
          storeId: storeId,
          inStock: patch['inStock'] as bool,
        );
      };

      final result = await engine.drainMutationQueue(storeId);
      expect(result.failed, 1);
      expect(result.succeeded, 1);

      final all = await db.listAllMutationsForStore(storeId);
      expect(all, hasLength(1));
      expect(all.first.entityId, 'sp-bad');
      expect(all.first.status, MutationStatus.failed);
    });
  });

  group('Drift delta pull sync & store isolation', () {
    test('paginates catalog delta sync, persists updatedSince, and protects pending edits',
        () async {
      const storeId = 'store-a';
      final page1Time = DateTime.utc(2026, 12, 13, 6, 10, 0);
      final page2Time = DateTime.utc(2026, 12, 13, 6, 15, 0);

      api.onListStoreItems = (updatedSinceIso, cursor) async {
        if (updatedSinceIso == null && cursor == null) {
          return CatalogDeltaPage(
            items: [
              sampleStoreProduct(
                id: 'sp-1',
                storeId: storeId,
                nameEn: 'Tata Salt 1 kg',
                pricePaise: 3000,
              ),
            ],
            nextCursor: 'sp-1',
            serverTime: page1Time,
          );
        }
        if (updatedSinceIso == null && cursor == 'sp-1') {
          return CatalogDeltaPage(
            items: [
              sampleStoreProduct(
                id: 'sp-2',
                storeId: storeId,
                nameEn: 'Nandini Milk 500 ml',
                pricePaise: 2400,
              ),
            ],
            nextCursor: null,
            serverTime: page1Time,
          );
        }
        // Delta sync call with updatedSince cursor
        return CatalogDeltaPage(
          items: [
            sampleStoreProduct(
              id: 'sp-1',
              storeId: storeId,
              nameEn: 'Tata Salt 1 kg',
              pricePaise: 3100, // server value should NOT overwrite pending local edit!
            ),
            sampleStoreProduct(
              id: 'sp-2',
              storeId: storeId,
              nameEn: 'Nandini Milk 500 ml',
              pricePaise: 2500, // no pending local edit -> updated from server
            ),
          ],
          nextCursor: null,
          serverTime: page2Time,
        );
      };

      // Initial full pull across 2 pages.
      final firstPull = await engine.pullCatalogDelta(storeId);
      expect(firstPull.syncedCount, 2);
      expect(
        await db.getSyncCursor(OfflineSyncEngine.catalogCursorKey(storeId)),
        page1Time.toIso8601String(),
      );

      // Queue an unsynced local edit on sp-1 while offline, then run delta pull.
      await engine.queuePriceUpdate(
        storeId: storeId,
        storeProductId: 'sp-1',
        pricePaise: 2800,
        attemptImmediateDrain: false,
      );

      final secondPull = await engine.pullCatalogDelta(storeId);
      expect(secondPull.syncedCount, 2);
      expect(api.listStoreItemsUpdatedSinceArgs.last, page1Time.toIso8601String());

      // sp-1 kept local optimistic price (2800); sp-2 took server update (2500).
      final sp1 = await db.getStoreProductById(storeId, 'sp-1');
      final sp2 = await db.getStoreProductById(storeId, 'sp-2');
      expect(sp1?.pricePaise, 2800);
      expect(sp1?.hasPendingMutation, isTrue);
      expect(sp2?.pricePaise, 2500);
      expect(sp2?.hasPendingMutation, isFalse);

      // Instant local search works case-insensitively.
      final milkMatches = await db.searchStoreProducts(storeId, query: 'nandini');
      expect(milkMatches.map((e) => e.id), ['sp-2']);
    });

    test('isolates local products and orders by storeId and clears on logout',
        () async {
      await db.upsertStoreProductsFromServer('store-a', [
        sampleStoreProduct(id: 'sp-a', storeId: 'store-a', nameEn: 'Store A Dal'),
      ]);
      await db.upsertStoreProductsFromServer('store-b', [
        sampleStoreProduct(id: 'sp-b', storeId: 'store-b', nameEn: 'Store B Rice'),
      ]);

      final storeAItems = await db.searchStoreProducts('store-a');
      final storeBItems = await db.searchStoreProducts('store-b');
      expect(storeAItems.map((e) => e.id), ['sp-a']);
      expect(storeBItems.map((e) => e.id), ['sp-b']);

      await db.upsertOrdersToday('store-a', [
        OwnerOrderDto(
          id: 'ord-1',
          storeId: 'store-a',
          orderNumber: 'PK-20261213-0001',
          status: 'PLACED',
          fulfillmentType: 'DELIVERY',
          paymentMethod: 'UPI_DIRECT',
          paymentStatus: 'PENDING',
          subtotalPaise: 15000,
          deliveryFeePaise: 2000,
          totalPaise: 17000,
          itemCount: 3,
          customerName: 'Asha',
          customerPhoneMasked: '99XXXX1111',
          placedAt: DateTime.utc(2026, 12, 13, 5, 30),
          items: const [],
        ),
      ]);

      expect(await db.listOrdersToday('store-a'), hasLength(1));
      expect(await db.listOrdersToday('store-b'), isEmpty);

      await db.clearAllLocalData();
      expect(await db.searchStoreProducts('store-a'), isEmpty);
      expect(await db.listOrdersToday('store-a'), isEmpty);
    });
  });
}

/// Deterministic [Timer] so retry scheduling can be asserted without waiting.
class _FakeTimer implements Timer {
  _FakeTimer(this.delay, this._callback);

  final Duration delay;
  final void Function() _callback;
  bool _active = true;

  void fire() {
    if (!_active) return;
    _active = false;
    _callback();
  }

  @override
  void cancel() => _active = false;

  @override
  bool get isActive => _active;

  @override
  int get tick => _active ? 0 : 1;
}
