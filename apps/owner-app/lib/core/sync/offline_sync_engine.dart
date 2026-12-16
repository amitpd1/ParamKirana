import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:uuid/uuid.dart';

import '../db/owner_database.dart';
import '../formatters/indian_formatters.dart';
import '../logging/safe_logger.dart';
import '../models/owner_models.dart';
import '../network/owner_api_client.dart';
import 'connectivity_monitor.dart';

class MutationDrainResult {
  const MutationDrainResult({
    this.succeeded = 0,
    this.retried = 0,
    this.failed = 0,
    this.skippedOffline = false,
  });

  final int succeeded;
  final int retried;
  final int failed;
  final bool skippedOffline;
}

class CatalogPullResult {
  const CatalogPullResult({
    required this.syncedCount,
    this.serverTime,
    this.skippedOffline = false,
  });

  final int syncedCount;
  final DateTime? serverTime;
  final bool skippedOffline;
}

typedef RetryTimerFactory = Timer Function(
  Duration delay,
  void Function() callback,
);

/// Connectivity-aware FIFO mutation sync queue and catalog/orders delta puller.
class OfflineSyncEngine {
  OfflineSyncEngine({
    required OwnerDatabase database,
    required OwnerApiGateway api,
    required ConnectivityMonitor connectivity,
    SafeLogger? logger,
    DateTime Function()? clock,
    Uuid? uuid,
    RetryTimerFactory? timerFactory,
    this.maxRetries = 5,
    this.baseBackoffSeconds = 5,
    this.maxBackoffSeconds = 300,
  })  : _db = database,
        _api = api,
        _connectivity = connectivity,
        _logger = logger ?? SafeLogger(),
        _clock = clock ?? (() => DateTime.now().toUtc()),
        _uuid = uuid ?? const Uuid(),
        _timerFactory = timerFactory ?? Timer.new;

  final OwnerDatabase _db;
  final OwnerApiGateway _api;
  final ConnectivityMonitor _connectivity;
  final SafeLogger _logger;
  final DateTime Function() _clock;
  final Uuid _uuid;
  final RetryTimerFactory _timerFactory;
  final int maxRetries;
  final int baseBackoffSeconds;
  final int maxBackoffSeconds;

  StreamSubscription<bool>? _connectivitySub;
  bool _isDraining = false;
  String? _autoSyncStoreId;
  Timer? _retryTimer;

  /// Lower bound for a scheduled re-drain, so a persistent local failure can
  /// never turn into a tight retry loop.
  static const Duration minRetryTimerDelay = Duration(seconds: 1);

  static String catalogCursorKey(String storeId) =>
      'catalog_last_sync_iso:$storeId';

  /// Starts automatically draining mutations & pulling deltas whenever
  /// the device reconnects to 4G/Wi-Fi.
  void startAutoSync(String storeId) {
    _connectivitySub?.cancel();
    _cancelRetryTimer();
    _autoSyncStoreId = storeId;
    _connectivitySub = _connectivity.onOnlineChanged.listen((online) {
      if (online) {
        unawaited(syncStore(storeId));
      }
    });
  }

  Future<void> stopAutoSync() async {
    _autoSyncStoreId = null;
    _cancelRetryTimer();
    final sub = _connectivitySub;
    _connectivitySub = null;
    if (sub != null) {
      unawaited(sub.cancel());
    }
  }

  /// Optimistically updates local price in Drift and queues a FIFO mutation.
  Future<String> queuePriceUpdate({
    required String storeId,
    required String storeProductId,
    required int pricePaise,
    bool attemptImmediateDrain = true,
  }) async {
    final mutationId = _uuid.v4();
    await _db.enqueueProductPriceUpdate(
      mutationId: mutationId,
      storeId: storeId,
      storeProductId: storeProductId,
      pricePaise: pricePaise,
      now: _clock(),
    );
    if (attemptImmediateDrain) {
      unawaited(drainMutationQueue(storeId));
    }
    return mutationId;
  }

  /// Optimistically toggles local stock in Drift and queues a FIFO mutation.
  Future<String> queueStockToggle({
    required String storeId,
    required String storeProductId,
    required bool inStock,
    bool attemptImmediateDrain = true,
  }) async {
    final mutationId = _uuid.v4();
    await _db.enqueueProductStockToggle(
      mutationId: mutationId,
      storeId: storeId,
      storeProductId: storeProductId,
      inStock: inStock,
      now: _clock(),
    );
    if (attemptImmediateDrain) {
      unawaited(drainMutationQueue(storeId));
    }
    return mutationId;
  }

  /// Optimistically updates loose-item weight steps in Drift and queues a mutation.
  Future<String> queueWeightStepsUpdate({
    required String storeId,
    required String storeProductId,
    required List<int> weightStepsGrams,
    bool attemptImmediateDrain = true,
  }) async {
    final mutationId = _uuid.v4();
    await _db.enqueueProductWeightStepsUpdate(
      mutationId: mutationId,
      storeId: storeId,
      storeProductId: storeProductId,
      weightStepsGrams: weightStepsGrams,
      now: _clock(),
    );
    if (attemptImmediateDrain) {
      unawaited(drainMutationQueue(storeId));
    }
    return mutationId;
  }

  /// Queues a store online/closed toggle mutation.
  Future<String> queueStoreOpenToggle({
    required String storeId,
    required bool isOpenNow,
    bool attemptImmediateDrain = true,
  }) async {
    final mutationId = _uuid.v4();
    await _db.enqueueStoreOpenToggle(
      mutationId: mutationId,
      storeId: storeId,
      isOpenNow: isOpenNow,
      now: _clock(),
    );
    if (attemptImmediateDrain) {
      unawaited(drainMutationQueue(storeId));
    }
    return mutationId;
  }

  /// Drains pending mutations first, then pulls catalog delta and today's orders.
  Future<void> syncStore(String storeId) async {
    if (!await _connectivity.isOnline()) {
      return;
    }
    await drainMutationQueue(storeId);
    await pullCatalogDelta(storeId);
    await pullOrdersToday(storeId);
  }

  /// Drains due `pending_mutations` strictly FIFO.
  Future<MutationDrainResult> drainMutationQueue(String storeId) async {
    if (_isDraining) {
      return const MutationDrainResult();
    }
    if (!await _connectivity.isOnline()) {
      return const MutationDrainResult(skippedOffline: true);
    }

    _isDraining = true;
    var succeeded = 0;
    var retried = 0;
    var failed = 0;

    try {
      final dueMutations = await _db.listDuePendingMutations(storeId, _clock());
      for (final mutation in dueMutations) {
        try {
          final serverProduct = await _dispatchMutation(mutation);
          await _db.markMutationSucceeded(
            mutationId: mutation.mutationId,
            storeId: storeId,
            entityType: mutation.entityType,
            entityId: mutation.entityId,
            serverProduct: serverProduct,
          );
          succeeded += 1;
        } on OwnerApiException catch (err) {
          final nextAttempt = mutation.retryCount + 1;
          if (!err.isRetryable || nextAttempt >= maxRetries) {
            await _db.markMutationFailed(
              mutationId: mutation.mutationId,
              storeId: storeId,
              entityType: mutation.entityType,
              entityId: mutation.entityId,
              retryCount: nextAttempt,
              errorMessage: err.message,
            );
            failed += 1;
            _logger.warn('Offline mutation permanently failed', {
              'storeId': storeId,
              'mutationType': mutation.mutationType,
              'statusCode': err.statusCode,
              'code': err.code,
            });
            // Non-retryable client error shouldn't stall subsequent mutations.
            continue;
          }

          final delaySec = computeBackoffSeconds(mutation.retryCount);
          final nextRetryAt = _clock().add(Duration(seconds: delaySec));
          await _db.markMutationRetry(
            mutationId: mutation.mutationId,
            storeId: storeId,
            nextRetryCount: nextAttempt,
            nextRetryAt: nextRetryAt,
            errorMessage: err.message,
          );
          retried += 1;
          _logger.warn('Offline mutation scheduled for retry', {
            'storeId': storeId,
            'mutationType': mutation.mutationType,
            'retryCount': nextAttempt,
            'delaySec': delaySec,
          });
          // Preserve strict FIFO ordering when a transient/network error occurs.
          break;
        } catch (err) {
          final nextAttempt = mutation.retryCount + 1;
          if (nextAttempt >= maxRetries) {
            await _db.markMutationFailed(
              mutationId: mutation.mutationId,
              storeId: storeId,
              entityType: mutation.entityType,
              entityId: mutation.entityId,
              retryCount: nextAttempt,
              errorMessage: SafeLogger.sanitizeString(err.toString()),
            );
            failed += 1;
            continue;
          }
          final delaySec = computeBackoffSeconds(mutation.retryCount);
          await _db.markMutationRetry(
            mutationId: mutation.mutationId,
            storeId: storeId,
            nextRetryCount: nextAttempt,
            nextRetryAt: _clock().add(Duration(seconds: delaySec)),
            errorMessage: SafeLogger.sanitizeString(err.toString()),
          );
          retried += 1;
          break;
        }
      }
    } finally {
      _isDraining = false;
      await _scheduleRetryTimer(storeId);
    }

    return MutationDrainResult(
      succeeded: succeeded,
      retried: retried,
      failed: failed,
    );
  }

  /// Pulls catalog updates since the stored `updatedSince` cursor across all pages.
  Future<CatalogPullResult> pullCatalogDelta(String storeId) async {
    if (!await _connectivity.isOnline()) {
      return const CatalogPullResult(syncedCount: 0, skippedOffline: true);
    }

    final cursorKey = catalogCursorKey(storeId);
    final updatedSinceIso = await _db.getSyncCursor(cursorKey);

    String? pageCursor;
    DateTime? snapshotServerTime;
    var syncedCount = 0;

    do {
      final page = await _api.listStoreItems(
        updatedSinceIso: updatedSinceIso,
        cursor: pageCursor,
        limit: 100,
      );
      snapshotServerTime ??= page.serverTime;

      if (page.items.isNotEmpty) {
        await _db.upsertStoreProductsFromServer(storeId, page.items);
        syncedCount += page.items.length;
      }
      pageCursor = page.nextCursor;
    } while (pageCursor != null && pageCursor.isNotEmpty);

    await _db.setSyncCursor(
      cursorKey,
      snapshotServerTime.toUtc().toIso8601String(),
      now: _clock(),
    );

    return CatalogPullResult(
      syncedCount: syncedCount,
      serverTime: snapshotServerTime,
    );
  }

  /// Pulls today's IST orders into `local_orders_today`.
  Future<int> pullOrdersToday(String storeId) async {
    if (!await _connectivity.isOnline()) {
      return 0;
    }
    final dateIst = istDateYyyyMmDd(_clock());
    String? pageCursor;
    var totalSynced = 0;

    do {
      final page = await _api.listOrders(
        dateIst: dateIst,
        cursor: pageCursor,
        limit: 50,
      );
      if (page.orders.isNotEmpty) {
        await _db.upsertOrdersToday(storeId, page.orders);
        totalSynced += page.orders.length;
      }
      pageCursor = page.nextCursor;
    } while (pageCursor != null && pageCursor.isNotEmpty);

    return totalSynced;
  }

  /// While auto-sync is active for [storeId], arms a one-shot timer for the
  /// head of the queue so mutations in backoff are retried even if the
  /// device stays online (no connectivity change) and no new edit is queued.
  /// Also picks up mutations enqueued while a drain was already running.
  Future<void> _scheduleRetryTimer(String storeId) async {
    if (_autoSyncStoreId != storeId) {
      return;
    }
    _cancelRetryTimer();
    try {
      final pending = await _db.listPendingMutations(storeId);
      if (pending.isEmpty || _autoSyncStoreId != storeId) {
        return;
      }
      final retryAt = pending.first.nextRetryAt;
      var delay = retryAt == null
          ? Duration.zero
          : retryAt.toUtc().difference(_clock());
      if (delay < minRetryTimerDelay) {
        delay = minRetryTimerDelay;
      }
      _retryTimer = _timerFactory(delay, () {
        _retryTimer = null;
        if (_autoSyncStoreId != storeId) {
          return;
        }
        unawaited(_drainSafely(storeId));
      });
    } catch (err) {
      _logger.warn('Could not schedule offline mutation retry', {
        'storeId': storeId,
        'err': err.toString(),
      });
    }
  }

  Future<void> _drainSafely(String storeId) async {
    try {
      await drainMutationQueue(storeId);
    } catch (err) {
      _logger.warn('Scheduled offline mutation drain failed', {
        'storeId': storeId,
        'err': err.toString(),
      });
    }
  }

  void _cancelRetryTimer() {
    _retryTimer?.cancel();
    _retryTimer = null;
  }

  int computeBackoffSeconds(int currentRetryCount) {
    final factor = pow(2, currentRetryCount.clamp(0, 10)).toInt();
    return min(maxBackoffSeconds, baseBackoffSeconds * factor);
  }

  Future<StoreProductDto?> _dispatchMutation(
    PendingMutationRow mutation,
  ) async {
    final decoded = jsonDecode(mutation.payloadJson);
    if (decoded is! Map<String, dynamic>) {
      throw const OwnerApiException(
        message: 'Corrupted offline mutation payload',
        statusCode: 400,
        code: 'CORRUPTED_MUTATION',
      );
    }

    switch (mutation.mutationType) {
      case MutationType.updateProductPrice:
      case MutationType.toggleProductStock:
      case MutationType.updateProductWeightSteps:
        return _api.updateStoreItem(
          storeProductId: mutation.entityId,
          patch: decoded,
        );
      case MutationType.updateStoreOpenStatus:
        await _api.updateOwnerStore(decoded);
        return null;
      default:
        throw OwnerApiException(
          message: 'Unsupported mutation type: ${mutation.mutationType}',
          statusCode: 400,
          code: 'UNSUPPORTED_MUTATION',
        );
    }
  }
}
