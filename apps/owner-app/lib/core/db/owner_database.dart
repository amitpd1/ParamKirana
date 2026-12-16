import 'dart:convert';

import 'package:drift/drift.dart';

import '../models/owner_models.dart';

part 'owner_database.g.dart';

/// Offline catalog cache scoped by `storeId`.
/// Powers instant (<50 ms) local search in Items tab and future on-device AI grounding.
@DataClassName('LocalStoreProductRow')
class LocalStoreProducts extends Table {
  @override
  String get tableName => 'local_store_products';

  TextColumn get id => text()();
  TextColumn get storeId => text()();
  TextColumn get masterProductId => text().nullable()();
  TextColumn get categoryId => text()();
  TextColumn get categoryNameEn => text().nullable()();
  TextColumn get categoryNameKn => text().nullable()();
  TextColumn get nameEn => text()();
  TextColumn get nameKn => text().nullable()();
  TextColumn get brand => text().nullable()();
  TextColumn get packSizeLabel => text().nullable()();
  TextColumn get imageUrl => text().nullable()();
  IntColumn get pricePaise => integer()();
  IntColumn get mrpPaise => integer()();
  TextColumn get unitType => text().withDefault(const Constant('PACKED'))();
  TextColumn get weightStepsJson => text().withDefault(const Constant('[]'))();
  BoolColumn get inStock => boolean().withDefault(const Constant(true))();
  BoolColumn get isFeatured => boolean().withDefault(const Constant(false))();
  TextColumn get reviewStatus =>
      text().withDefault(const Constant('APPROVED'))();
  DateTimeColumn get updatedAt => dateTime()();
  BoolColumn get hasPendingMutation =>
      boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}

/// Offline cache of today's orders for the active store.
@DataClassName('LocalOrderTodayRow')
class LocalOrdersToday extends Table {
  @override
  String get tableName => 'local_orders_today';

  TextColumn get id => text()();
  TextColumn get storeId => text()();
  TextColumn get orderNumber => text()();
  TextColumn get status => text()();
  TextColumn get fulfillmentType => text()();
  TextColumn get paymentMethod => text()();
  TextColumn get paymentStatus => text()();
  IntColumn get subtotalPaise => integer()();
  IntColumn get deliveryFeePaise => integer()();
  IntColumn get totalPaise => integer()();
  IntColumn get itemCount => integer()();
  TextColumn get customerName => text().nullable()();
  TextColumn get customerPhoneMasked => text().nullable()();
  TextColumn get pickupCode => text().nullable()();
  IntColumn get estimatedReadyMinutes => integer().nullable()();
  TextColumn get customerNote => text().nullable()();
  TextColumn get addressSnapshotJson => text().nullable()();
  TextColumn get itemsJson => text().withDefault(const Constant('[]'))();
  DateTimeColumn get placedAt => dateTime()();
  DateTimeColumn get acceptedAt => dateTime().nullable()();
  DateTimeColumn get completedAt => dateTime().nullable()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Strict FIFO queue for offline mutations (price edits, stock toggles, store open/close).
@DataClassName('PendingMutationRow')
class PendingMutations extends Table {
  @override
  String get tableName => 'pending_mutations';

  IntColumn get sequence => integer().autoIncrement()();
  TextColumn get mutationId => text().unique()();
  TextColumn get storeId => text()();
  TextColumn get entityType => text()();
  TextColumn get entityId => text()();
  TextColumn get mutationType => text()();
  TextColumn get payloadJson => text()();
  TextColumn get status => text().withDefault(const Constant('PENDING'))();
  IntColumn get retryCount => integer().withDefault(const Constant(0))();
  TextColumn get lastError => text().nullable()();
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get nextRetryAt => dateTime().nullable()();
}

/// Key-value metadata table for delta sync cursors (`updatedSince`).
@DataClassName('SyncMetadataRow')
class SyncMetadata extends Table {
  @override
  String get tableName => 'sync_metadata';

  TextColumn get key => text()();
  TextColumn get value => text()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {key};
}

class MutationType {
  static const String updateProductPrice = 'UPDATE_PRODUCT_PRICE';
  static const String toggleProductStock = 'TOGGLE_PRODUCT_STOCK';
  static const String updateProductWeightSteps = 'UPDATE_PRODUCT_WEIGHT_STEPS';
  static const String updateStoreOpenStatus = 'UPDATE_STORE_OPEN_STATUS';
}

class MutationEntityType {
  static const String storeProduct = 'STORE_PRODUCT';
  static const String store = 'STORE';
}

class MutationStatus {
  static const String pending = 'PENDING';
  static const String failed = 'FAILED';
}

@DriftDatabase(
  tables: [
    LocalStoreProducts,
    LocalOrdersToday,
    PendingMutations,
    SyncMetadata,
  ],
)
class OwnerDatabase extends _$OwnerDatabase {
  OwnerDatabase(super.executor);

  @override
  int get schemaVersion => 1;

  /// Upserts catalog items pulled from the server while preserving local
  /// optimistic values for any product that still has queued offline edits.
  Future<void> upsertStoreProductsFromServer(
    String storeId,
    List<StoreProductDto> items,
  ) async {
    if (items.isEmpty) {
      return;
    }
    await transaction(() async {
      final ids = items.map((e) => e.id).toList();
      final existingRows = await (select(localStoreProducts)
            ..where(
              (tbl) => tbl.storeId.equals(storeId) & tbl.id.isIn(ids),
            ))
          .get();
      final existingById = {for (final row in existingRows) row.id: row};

      for (final dto in items) {
        final existing = existingById[dto.id];
        final preserveLocalOptimistic = existing?.hasPendingMutation == true;

        final companion = LocalStoreProductsCompanion(
          id: Value(dto.id),
          storeId: Value(storeId),
          masterProductId: Value(dto.masterProductId),
          categoryId: Value(dto.categoryId),
          categoryNameEn: Value(dto.categoryNameEn),
          categoryNameKn: Value(dto.categoryNameKn),
          nameEn: Value(dto.nameEn),
          nameKn: Value(dto.nameKn),
          brand: Value(dto.brand),
          packSizeLabel: Value(dto.packSizeLabel),
          imageUrl: Value(dto.imageUrl),
          pricePaise: Value(
            preserveLocalOptimistic ? existing!.pricePaise : dto.pricePaise,
          ),
          mrpPaise: Value(dto.mrpPaise),
          unitType: Value(dto.unitType),
          weightStepsJson: Value(
            preserveLocalOptimistic
                ? existing!.weightStepsJson
                : jsonEncode(dto.weightStepsGrams),
          ),
          inStock: Value(
            preserveLocalOptimistic ? existing!.inStock : dto.inStock,
          ),
          isFeatured: Value(dto.isFeatured),
          reviewStatus: Value(dto.reviewStatus),
          updatedAt: Value(dto.updatedAt.toUtc()),
          hasPendingMutation: Value(preserveLocalOptimistic),
        );

        await into(localStoreProducts).insertOnConflictUpdate(companion);
      }
    });
  }

  /// Searches cached store products locally for instant (<50 ms) filtering.
  Future<List<LocalStoreProductRow>> searchStoreProducts(
    String storeId, {
    String? query,
    String? categoryId,
  }) async {
    final stmt = select(localStoreProducts)
      ..where((tbl) => tbl.storeId.equals(storeId));

    if (categoryId != null && categoryId.isNotEmpty) {
      stmt.where((tbl) => tbl.categoryId.equals(categoryId));
    }
    if (query != null && query.trim().isNotEmpty) {
      final pattern = '%${query.trim().toLowerCase()}%';
      stmt.where(
        (tbl) =>
            tbl.nameEn.lower().like(pattern) |
            tbl.nameKn.lower().like(pattern) |
            tbl.brand.lower().like(pattern),
      );
    }

    stmt.orderBy([(tbl) => OrderingTerm.asc(tbl.nameEn)]);
    return stmt.get();
  }

  Stream<List<LocalStoreProductRow>> watchStoreProducts(String storeId) {
    return (select(localStoreProducts)
          ..where((tbl) => tbl.storeId.equals(storeId))
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.nameEn)]))
        .watch();
  }

  Future<LocalStoreProductRow?> getStoreProductById(
    String storeId,
    String storeProductId,
  ) {
    return (select(localStoreProducts)
          ..where(
            (tbl) =>
                tbl.storeId.equals(storeId) & tbl.id.equals(storeProductId),
          ))
        .getSingleOrNull();
  }

  /// Decodes a cached Drift [LocalStoreProductRow] into a [StoreProductDto].
  StoreProductDto decodeStoreProductRow(LocalStoreProductRow row) {
    List<int> steps = const [];
    try {
      final parsed = jsonDecode(row.weightStepsJson);
      if (parsed is List) {
        steps = parsed.whereType<num>().map((e) => e.toInt()).toList();
      }
    } catch (_) {
      steps = const [];
    }

    return StoreProductDto(
      id: row.id,
      storeId: row.storeId,
      masterProductId: row.masterProductId,
      categoryId: row.categoryId,
      nameEn: row.nameEn,
      nameKn: row.nameKn,
      brand: row.brand,
      packSizeLabel: row.packSizeLabel,
      imageUrl: row.imageUrl,
      categoryNameEn: row.categoryNameEn,
      categoryNameKn: row.categoryNameKn,
      pricePaise: row.pricePaise,
      mrpPaise: row.mrpPaise,
      unitType: row.unitType,
      weightStepsGrams: steps,
      inStock: row.inStock,
      isFeatured: row.isFeatured,
      reviewStatus: row.reviewStatus,
      updatedAt: row.updatedAt.toUtc(),
      hasPendingMutation: row.hasPendingMutation,
    );
  }

  Future<void> upsertSingleStoreProduct(
    String storeId,
    StoreProductDto item,
  ) {
    return upsertStoreProductsFromServer(storeId, [item]);
  }

  Future<int> countPendingMutations(String storeId) async {
    final rows = await listPendingMutations(storeId);
    return rows.length;
  }

  /// Upserts today's orders for [storeId] into `local_orders_today`.
  Future<void> upsertOrdersToday(
    String storeId,
    List<OwnerOrderDto> orders,
  ) async {
    if (orders.isEmpty) {
      return;
    }
    final now = DateTime.now().toUtc();
    await batch((b) {
      b.insertAllOnConflictUpdate(
        localOrdersToday,
        orders.map((order) {
          return LocalOrdersTodayCompanion(
            id: Value(order.id),
            storeId: Value(storeId),
            orderNumber: Value(order.orderNumber),
            status: Value(order.status),
            fulfillmentType: Value(order.fulfillmentType),
            paymentMethod: Value(order.paymentMethod),
            paymentStatus: Value(order.paymentStatus),
            subtotalPaise: Value(order.subtotalPaise),
            deliveryFeePaise: Value(order.deliveryFeePaise),
            totalPaise: Value(order.totalPaise),
            itemCount: Value(order.itemCount),
            customerName: Value(order.customerName),
            customerPhoneMasked: Value(order.customerPhoneMasked),
            pickupCode: Value(order.pickupCode),
            estimatedReadyMinutes: Value(order.estimatedReadyMinutes),
            customerNote: Value(order.customerNote),
            addressSnapshotJson: Value(
              order.addressSnapshot != null
                  ? jsonEncode(order.addressSnapshot)
                  : null,
            ),
            itemsJson: Value(jsonEncode(order.items)),
            placedAt: Value(order.placedAt.toUtc()),
            acceptedAt: Value(order.acceptedAt?.toUtc()),
            completedAt: Value(order.completedAt?.toUtc()),
            updatedAt: Value(now),
          );
        }),
      );
    });
  }

  Future<List<LocalOrderTodayRow>> listOrdersToday(String storeId) {
    return (select(localOrdersToday)
          ..where((tbl) => tbl.storeId.equals(storeId))
          ..orderBy([(tbl) => OrderingTerm.desc(tbl.placedAt)]))
        .get();
  }

  Stream<List<LocalOrderTodayRow>> watchOrdersToday(String storeId) {
    return (select(localOrdersToday)
          ..where((tbl) => tbl.storeId.equals(storeId))
          ..orderBy([(tbl) => OrderingTerm.desc(tbl.placedAt)]))
        .watch();
  }

  Future<LocalOrderTodayRow?> getOrderTodayById(
    String storeId,
    String orderId,
  ) {
    return (select(localOrdersToday)
          ..where(
            (tbl) => tbl.storeId.equals(storeId) & tbl.id.equals(orderId),
          ))
        .getSingleOrNull();
  }

  /// Decodes a cached Drift [LocalOrderTodayRow] back into an [OwnerOrderDto].
  OwnerOrderDto decodeOrderRow(LocalOrderTodayRow row) {
    List<Map<String, dynamic>> decodedItems = const [];
    try {
      final parsed = jsonDecode(row.itemsJson);
      if (parsed is List) {
        decodedItems = parsed.whereType<Map<String, dynamic>>().toList();
      }
    } catch (_) {
      decodedItems = const [];
    }

    Map<String, dynamic>? decodedAddress;
    if (row.addressSnapshotJson != null &&
        row.addressSnapshotJson!.isNotEmpty) {
      try {
        final parsed = jsonDecode(row.addressSnapshotJson!);
        if (parsed is Map<String, dynamic>) {
          decodedAddress = parsed;
        }
      } catch (_) {
        decodedAddress = null;
      }
    }

    return OwnerOrderDto(
      id: row.id,
      storeId: row.storeId,
      orderNumber: row.orderNumber,
      status: row.status,
      fulfillmentType: row.fulfillmentType,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.paymentStatus,
      subtotalPaise: row.subtotalPaise,
      deliveryFeePaise: row.deliveryFeePaise,
      totalPaise: row.totalPaise,
      itemCount: row.itemCount,
      customerName: row.customerName,
      customerPhoneMasked: row.customerPhoneMasked,
      pickupCode: row.pickupCode,
      estimatedReadyMinutes: row.estimatedReadyMinutes,
      customerNote: row.customerNote,
      addressSnapshot: decodedAddress,
      items: decodedItems,
      placedAt: row.placedAt.toUtc(),
      acceptedAt: row.acceptedAt?.toUtc(),
      completedAt: row.completedAt?.toUtc(),
    );
  }

  /// Upserts a single order while preserving cached items/customer info when the
  /// server response only contains the updated order header.
  Future<OwnerOrderDto> upsertOrderMerged(
    String storeId,
    OwnerOrderDto updated,
  ) async {
    final existingRow = await getOrderTodayById(storeId, updated.id);
    final merged = existingRow != null
        ? decodeOrderRow(existingRow).mergeWith(updated)
        : updated;
    await upsertOrdersToday(storeId, [merged]);
    return merged;
  }

  /// Optimistically updates local price and queues a FIFO mutation.
  Future<void> enqueueProductPriceUpdate({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required int pricePaise,
    DateTime? now,
  }) async {
    final timestamp = (now ?? DateTime.now()).toUtc();
    await transaction(() async {
      await (update(localStoreProducts)
            ..where(
              (tbl) =>
                  tbl.storeId.equals(storeId) & tbl.id.equals(storeProductId),
            ))
          .write(
        LocalStoreProductsCompanion(
          pricePaise: Value(pricePaise),
          updatedAt: Value(timestamp),
          hasPendingMutation: const Value(true),
        ),
      );

      await into(pendingMutations).insert(
        PendingMutationsCompanion.insert(
          mutationId: mutationId,
          storeId: storeId,
          entityType: MutationEntityType.storeProduct,
          entityId: storeProductId,
          mutationType: MutationType.updateProductPrice,
          payloadJson: jsonEncode({'pricePaise': pricePaise}),
          createdAt: timestamp,
        ),
      );
    });
  }

  /// Optimistically toggles local stock and queues a FIFO mutation.
  Future<void> enqueueProductStockToggle({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required bool inStock,
    DateTime? now,
  }) async {
    final timestamp = (now ?? DateTime.now()).toUtc();
    await transaction(() async {
      await (update(localStoreProducts)
            ..where(
              (tbl) =>
                  tbl.storeId.equals(storeId) & tbl.id.equals(storeProductId),
            ))
          .write(
        LocalStoreProductsCompanion(
          inStock: Value(inStock),
          updatedAt: Value(timestamp),
          hasPendingMutation: const Value(true),
        ),
      );

      await into(pendingMutations).insert(
        PendingMutationsCompanion.insert(
          mutationId: mutationId,
          storeId: storeId,
          entityType: MutationEntityType.storeProduct,
          entityId: storeProductId,
          mutationType: MutationType.toggleProductStock,
          payloadJson: jsonEncode({'inStock': inStock}),
          createdAt: timestamp,
        ),
      );
    });
  }

  /// Optimistically updates loose-item weight steps and queues a FIFO mutation.
  Future<void> enqueueProductWeightStepsUpdate({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required List<int> weightStepsGrams,
    DateTime? now,
  }) async {
    final timestamp = (now ?? DateTime.now()).toUtc();
    await transaction(() async {
      await (update(localStoreProducts)
            ..where(
              (tbl) =>
                  tbl.storeId.equals(storeId) & tbl.id.equals(storeProductId),
            ))
          .write(
        LocalStoreProductsCompanion(
          weightStepsJson: Value(jsonEncode(weightStepsGrams)),
          updatedAt: Value(timestamp),
          hasPendingMutation: const Value(true),
        ),
      );

      await into(pendingMutations).insert(
        PendingMutationsCompanion.insert(
          mutationId: mutationId,
          storeId: storeId,
          entityType: MutationEntityType.storeProduct,
          entityId: storeProductId,
          mutationType: MutationType.updateProductWeightSteps,
          payloadJson: jsonEncode({'weightStepsGrams': weightStepsGrams}),
          createdAt: timestamp,
        ),
      );
    });
  }

  /// Queues a store online/closed toggle mutation.
  Future<void> enqueueStoreOpenToggle({
    required String mutationId,
    required String storeId,
    required bool isOpenNow,
    DateTime? now,
  }) async {
    final timestamp = (now ?? DateTime.now()).toUtc();
    await into(pendingMutations).insert(
      PendingMutationsCompanion.insert(
        mutationId: mutationId,
        storeId: storeId,
        entityType: MutationEntityType.store,
        entityId: storeId,
        mutationType: MutationType.updateStoreOpenStatus,
        payloadJson: jsonEncode({'isOpenNow': isOpenNow}),
        createdAt: timestamp,
      ),
    );
  }

  /// Returns all `PENDING` mutations for [storeId] ordered strictly FIFO.
  Future<List<PendingMutationRow>> listPendingMutations(String storeId) {
    return (select(pendingMutations)
          ..where(
            (tbl) =>
                tbl.storeId.equals(storeId) &
                tbl.status.equals(MutationStatus.pending),
          )
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.sequence)]))
        .get();
  }

  /// Returns the leading run of `PENDING` mutations that are eligible to run
  /// at [now], in strict FIFO order.
  ///
  /// Stops at the first mutation still in its retry backoff window so a newer
  /// mutation can never overtake an older one (e.g. a stale price overwriting
  /// a newer price on the server).
  Future<List<PendingMutationRow>> listDuePendingMutations(
    String storeId,
    DateTime now,
  ) async {
    final utcNow = now.toUtc();
    final pending = await listPendingMutations(storeId);
    final due = <PendingMutationRow>[];
    for (final mutation in pending) {
      final retryAt = mutation.nextRetryAt;
      if (retryAt != null && retryAt.toUtc().isAfter(utcNow)) {
        break;
      }
      due.add(mutation);
    }
    return due;
  }

  Future<List<PendingMutationRow>> listAllMutationsForStore(String storeId) {
    return (select(pendingMutations)
          ..where((tbl) => tbl.storeId.equals(storeId))
          ..orderBy([(tbl) => OrderingTerm.asc(tbl.sequence)]))
        .get();
  }

  Stream<int> watchPendingMutationCount(String storeId) {
    final countExp = pendingMutations.sequence.count();
    final query = selectOnly(pendingMutations)
      ..addColumns([countExp])
      ..where(
        pendingMutations.storeId.equals(storeId) &
            pendingMutations.status.equals(MutationStatus.pending),
      );
    return query.watchSingle().map((row) => row.read(countExp) ?? 0);
  }

  /// Removes a completed mutation and clears `hasPendingMutation` if no other
  /// pending mutations remain for the same product.
  Future<void> markMutationSucceeded({
    required String mutationId,
    required String storeId,
    required String entityType,
    required String entityId,
    StoreProductDto? serverProduct,
  }) async {
    await transaction(() async {
      await (delete(pendingMutations)
            ..where(
              (tbl) =>
                  tbl.mutationId.equals(mutationId) &
                  tbl.storeId.equals(storeId),
            ))
          .go();

      if (entityType == MutationEntityType.storeProduct) {
        final remaining = await (select(pendingMutations)
              ..where(
                (tbl) =>
                    tbl.storeId.equals(storeId) &
                    tbl.entityType.equals(MutationEntityType.storeProduct) &
                    tbl.entityId.equals(entityId) &
                    tbl.status.equals(MutationStatus.pending),
              ))
            .get();
        final stillPending = remaining.isNotEmpty;

        if (serverProduct != null && !stillPending) {
          await into(localStoreProducts).insertOnConflictUpdate(
            LocalStoreProductsCompanion(
              id: Value(serverProduct.id),
              storeId: Value(storeId),
              masterProductId: Value(serverProduct.masterProductId),
              categoryId: Value(serverProduct.categoryId),
              categoryNameEn: Value(serverProduct.categoryNameEn),
              categoryNameKn: Value(serverProduct.categoryNameKn),
              nameEn: Value(serverProduct.nameEn),
              nameKn: Value(serverProduct.nameKn),
              brand: Value(serverProduct.brand),
              packSizeLabel: Value(serverProduct.packSizeLabel),
              imageUrl: Value(serverProduct.imageUrl),
              pricePaise: Value(serverProduct.pricePaise),
              mrpPaise: Value(serverProduct.mrpPaise),
              unitType: Value(serverProduct.unitType),
              weightStepsJson: Value(
                jsonEncode(serverProduct.weightStepsGrams),
              ),
              inStock: Value(serverProduct.inStock),
              isFeatured: Value(serverProduct.isFeatured),
              reviewStatus: Value(serverProduct.reviewStatus),
              updatedAt: Value(serverProduct.updatedAt.toUtc()),
              hasPendingMutation: const Value(false),
            ),
          );
        } else {
          await (update(localStoreProducts)
                ..where(
                  (tbl) =>
                      tbl.storeId.equals(storeId) & tbl.id.equals(entityId),
                ))
              .write(
            LocalStoreProductsCompanion(
              hasPendingMutation: Value(stillPending),
            ),
          );
        }
      }
    });
  }

  /// Schedules a retry for a transient mutation failure.
  Future<void> markMutationRetry({
    required String mutationId,
    required String storeId,
    required int nextRetryCount,
    required DateTime nextRetryAt,
    required String errorMessage,
  }) async {
    await (update(pendingMutations)
          ..where(
            (tbl) =>
                tbl.mutationId.equals(mutationId) &
                tbl.storeId.equals(storeId),
          ))
        .write(
      PendingMutationsCompanion(
        retryCount: Value(nextRetryCount),
        nextRetryAt: Value(nextRetryAt.toUtc()),
        lastError: Value(errorMessage),
      ),
    );
  }

  /// Marks a mutation as permanently `FAILED` (e.g. validation error or retry exhaustion).
  Future<void> markMutationFailed({
    required String mutationId,
    required String storeId,
    required String entityType,
    required String entityId,
    required int retryCount,
    required String errorMessage,
  }) async {
    await transaction(() async {
      await (update(pendingMutations)
            ..where(
              (tbl) =>
                  tbl.mutationId.equals(mutationId) &
                  tbl.storeId.equals(storeId),
            ))
          .write(
        PendingMutationsCompanion(
          status: const Value(MutationStatus.failed),
          retryCount: Value(retryCount),
          lastError: Value(errorMessage),
          nextRetryAt: const Value(null),
        ),
      );

      if (entityType == MutationEntityType.storeProduct) {
        final remaining = await (select(pendingMutations)
              ..where(
                (tbl) =>
                    tbl.storeId.equals(storeId) &
                    tbl.entityType.equals(MutationEntityType.storeProduct) &
                    tbl.entityId.equals(entityId) &
                    tbl.status.equals(MutationStatus.pending),
              ))
            .get();
        if (remaining.isEmpty) {
          await (update(localStoreProducts)
                ..where(
                  (tbl) =>
                      tbl.storeId.equals(storeId) & tbl.id.equals(entityId),
                ))
              .write(
            const LocalStoreProductsCompanion(
              hasPendingMutation: Value(false),
            ),
          );
        }
      }
    });
  }

  Future<String?> getSyncCursor(String key) async {
    final row = await (select(syncMetadata)
          ..where((tbl) => tbl.key.equals(key)))
        .getSingleOrNull();
    return row?.value;
  }

  Future<void> setSyncCursor(
    String key,
    String value, {
    DateTime? now,
  }) async {
    await into(syncMetadata).insertOnConflictUpdate(
      SyncMetadataCompanion(
        key: Value(key),
        value: Value(value),
        updatedAt: Value((now ?? DateTime.now()).toUtc()),
      ),
    );
  }

  /// Clears all cached store data (called on logout or DPDP deletion).
  Future<void> clearAllLocalData() async {
    await transaction(() async {
      await delete(localStoreProducts).go();
      await delete(localOrdersToday).go();
      await delete(pendingMutations).go();
      await delete(syncMetadata).go();
    });
  }
}
