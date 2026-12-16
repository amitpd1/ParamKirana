import 'dart:convert';

import '../core/db/database_connection.dart';
import '../core/db/owner_database.dart';
import '../core/models/owner_models.dart';

/// Pure-Dart in-memory [OwnerDatabase] used only by `lib/main_preview.dart`
/// so the full Owner App UI can run natively in Chrome without SQLite/WASM setup.
class InMemoryPreviewOwnerDatabase extends OwnerDatabase {
  InMemoryPreviewOwnerDatabase() : super(openInMemoryDatabaseConnection());

  final Map<String, LocalStoreProductRow> _products = {};
  final Map<String, LocalOrderTodayRow> _orders = {};
  final List<PendingMutationRow> _mutations = [];
  final Map<String, String> _cursors = {};
  int _sequence = 0;

  @override
  Future<void> upsertStoreProductsFromServer(
    String storeId,
    List<StoreProductDto> items,
  ) async {
    for (final dto in items) {
      final existing = _products[dto.id];
      final preserve = existing?.hasPendingMutation == true;
      _products[dto.id] = LocalStoreProductRow(
        id: dto.id,
        storeId: storeId,
        masterProductId: dto.masterProductId,
        categoryId: dto.categoryId,
        categoryNameEn: dto.categoryNameEn,
        categoryNameKn: dto.categoryNameKn,
        nameEn: dto.nameEn,
        nameKn: dto.nameKn,
        brand: dto.brand,
        packSizeLabel: dto.packSizeLabel,
        imageUrl: dto.imageUrl,
        pricePaise: preserve ? existing!.pricePaise : dto.pricePaise,
        mrpPaise: dto.mrpPaise,
        unitType: dto.unitType,
        weightStepsJson: preserve
            ? existing!.weightStepsJson
            : jsonEncode(dto.weightStepsGrams),
        inStock: preserve ? existing!.inStock : dto.inStock,
        isFeatured: dto.isFeatured,
        reviewStatus: dto.reviewStatus,
        updatedAt: dto.updatedAt.toUtc(),
        hasPendingMutation: preserve,
      );
    }
  }

  @override
  Future<List<LocalStoreProductRow>> searchStoreProducts(
    String storeId, {
    String? query,
    String? categoryId,
  }) async {
    final q = query?.trim().toLowerCase() ?? '';
    final list = _products.values.where((row) {
      if (row.storeId != storeId) return false;
      if (categoryId != null &&
          categoryId.isNotEmpty &&
          row.categoryId != categoryId) {
        return false;
      }
      if (q.isNotEmpty) {
        final matchEn = row.nameEn.toLowerCase().contains(q);
        final matchKn = row.nameKn?.toLowerCase().contains(q) ?? false;
        final matchBrand = row.brand?.toLowerCase().contains(q) ?? false;
        if (!matchEn && !matchKn && !matchBrand) return false;
      }
      return true;
    }).toList()
      ..sort((a, b) => a.nameEn.compareTo(b.nameEn));
    return list;
  }

  @override
  Future<LocalStoreProductRow?> getStoreProductById(
    String storeId,
    String storeProductId,
  ) async {
    final row = _products[storeProductId];
    return row != null && row.storeId == storeId ? row : null;
  }

  @override
  Future<void> upsertOrdersToday(
    String storeId,
    List<OwnerOrderDto> orders,
  ) async {
    final now = DateTime.now().toUtc();
    for (final order in orders) {
      _orders[order.id] = LocalOrderTodayRow(
        id: order.id,
        storeId: storeId,
        orderNumber: order.orderNumber,
        status: order.status,
        fulfillmentType: order.fulfillmentType,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        subtotalPaise: order.subtotalPaise,
        deliveryFeePaise: order.deliveryFeePaise,
        totalPaise: order.totalPaise,
        itemCount: order.itemCount,
        customerName: order.customerName,
        customerPhoneMasked: order.customerPhoneMasked,
        pickupCode: order.pickupCode,
        estimatedReadyMinutes: order.estimatedReadyMinutes,
        customerNote: order.customerNote,
        addressSnapshotJson: order.addressSnapshot != null
            ? jsonEncode(order.addressSnapshot)
            : null,
        itemsJson: jsonEncode(order.items),
        placedAt: order.placedAt.toUtc(),
        acceptedAt: order.acceptedAt?.toUtc(),
        completedAt: order.completedAt?.toUtc(),
        updatedAt: now,
      );
    }
  }

  @override
  Future<List<LocalOrderTodayRow>> listOrdersToday(String storeId) async {
    final rows = _orders.values.where((r) => r.storeId == storeId).toList()
      ..sort((a, b) => b.placedAt.compareTo(a.placedAt));
    return rows;
  }

  @override
  Future<LocalOrderTodayRow?> getOrderTodayById(
    String storeId,
    String orderId,
  ) async {
    final row = _orders[orderId];
    return row != null && row.storeId == storeId ? row : null;
  }

  @override
  Future<void> enqueueProductPriceUpdate({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required int pricePaise,
    DateTime? now,
  }) async {
    final ts = (now ?? DateTime.now()).toUtc();
    final existing = _products[storeProductId];
    if (existing != null) {
      _products[storeProductId] = existing.copyWith(
        pricePaise: pricePaise,
        updatedAt: ts,
        hasPendingMutation: true,
      );
    }
    _mutations.add(
      PendingMutationRow(
        sequence: ++_sequence,
        mutationId: mutationId,
        storeId: storeId,
        entityType: MutationEntityType.storeProduct,
        entityId: storeProductId,
        mutationType: MutationType.updateProductPrice,
        payloadJson: jsonEncode({'pricePaise': pricePaise}),
        status: MutationStatus.pending,
        retryCount: 0,
        createdAt: ts,
      ),
    );
  }

  @override
  Future<void> enqueueProductStockToggle({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required bool inStock,
    DateTime? now,
  }) async {
    final ts = (now ?? DateTime.now()).toUtc();
    final existing = _products[storeProductId];
    if (existing != null) {
      _products[storeProductId] = existing.copyWith(
        inStock: inStock,
        updatedAt: ts,
        hasPendingMutation: true,
      );
    }
    _mutations.add(
      PendingMutationRow(
        sequence: ++_sequence,
        mutationId: mutationId,
        storeId: storeId,
        entityType: MutationEntityType.storeProduct,
        entityId: storeProductId,
        mutationType: MutationType.toggleProductStock,
        payloadJson: jsonEncode({'inStock': inStock}),
        status: MutationStatus.pending,
        retryCount: 0,
        createdAt: ts,
      ),
    );
  }

  @override
  Future<void> enqueueProductWeightStepsUpdate({
    required String mutationId,
    required String storeId,
    required String storeProductId,
    required List<int> weightStepsGrams,
    DateTime? now,
  }) async {
    final ts = (now ?? DateTime.now()).toUtc();
    final existing = _products[storeProductId];
    if (existing != null) {
      _products[storeProductId] = existing.copyWith(
        weightStepsJson: jsonEncode(weightStepsGrams),
        updatedAt: ts,
        hasPendingMutation: true,
      );
    }
    _mutations.add(
      PendingMutationRow(
        sequence: ++_sequence,
        mutationId: mutationId,
        storeId: storeId,
        entityType: MutationEntityType.storeProduct,
        entityId: storeProductId,
        mutationType: MutationType.updateProductWeightSteps,
        payloadJson: jsonEncode({'weightStepsGrams': weightStepsGrams}),
        status: MutationStatus.pending,
        retryCount: 0,
        createdAt: ts,
      ),
    );
  }

  @override
  Future<List<PendingMutationRow>> listPendingMutations(String storeId) async {
    return _mutations
        .where(
          (m) => m.storeId == storeId && m.status == MutationStatus.pending,
        )
        .toList();
  }

  @override
  Future<List<PendingMutationRow>> listDuePendingMutations(
    String storeId,
    DateTime now,
  ) async {
    return listPendingMutations(storeId);
  }

  @override
  Future<void> markMutationSucceeded({
    required String mutationId,
    required String storeId,
    required String entityType,
    required String entityId,
    StoreProductDto? serverProduct,
  }) async {
    _mutations.removeWhere(
      (m) => m.mutationId == mutationId && m.storeId == storeId,
    );
    final stillPending = _mutations.any(
      (m) =>
          m.storeId == storeId &&
          m.entityId == entityId &&
          m.status == MutationStatus.pending,
    );
    final existing = _products[entityId];
    if (existing != null) {
      _products[entityId] = existing.copyWith(hasPendingMutation: stillPending);
    }
  }

  @override
  Future<String?> getSyncCursor(String key) async => _cursors[key];

  @override
  Future<void> setSyncCursor(
    String key,
    String value, {
    DateTime? now,
  }) async {
    _cursors[key] = value;
  }

  @override
  Future<void> clearAllLocalData() async {
    _products.clear();
    _orders.clear();
    _mutations.clear();
    _cursors.clear();
  }
}
