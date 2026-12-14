import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/db/owner_database.dart';
import '../../core/logging/safe_logger.dart';
import '../../core/models/owner_models.dart';
import '../../core/network/owner_api_client.dart';
import '../../core/sync/offline_sync_engine.dart';

@immutable
class ItemsState {
  const ItemsState({
    this.storeId,
    this.items = const [],
    this.allCategories = const [],
    this.searchQuery = '',
    this.selectedCategoryId,
    this.pendingSyncCount = 0,
    this.isLoading = false,
    this.isSaving = false,
    this.errorMessage,
  });

  final String? storeId;
  final List<StoreProductDto> items;
  final List<({String id, String name})> allCategories;
  final String searchQuery;
  final String? selectedCategoryId;
  final int pendingSyncCount;
  final bool isLoading;
  final bool isSaving;
  final String? errorMessage;

  Set<String> get existingMasterProductIds => items
      .map((item) => item.masterProductId)
      .whereType<String>()
      .where((id) => id.isNotEmpty)
      .toSet();

  ItemsState copyWith({
    String? storeId,
    List<StoreProductDto>? items,
    List<({String id, String name})>? allCategories,
    String? searchQuery,
    String? selectedCategoryId,
    bool clearCategoryFilter = false,
    int? pendingSyncCount,
    bool? isLoading,
    bool? isSaving,
    String? errorMessage,
    bool clearError = false,
  }) {
    return ItemsState(
      storeId: storeId ?? this.storeId,
      items: items ?? this.items,
      allCategories: allCategories ?? this.allCategories,
      searchQuery: searchQuery ?? this.searchQuery,
      selectedCategoryId: clearCategoryFilter
          ? null
          : (selectedCategoryId ?? this.selectedCategoryId),
      pendingSyncCount: pendingSyncCount ?? this.pendingSyncCount,
      isLoading: isLoading ?? this.isLoading,
      isSaving: isSaving ?? this.isSaving,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class CustomItemSaveResult {
  const CustomItemSaveResult({
    this.item,
    this.errorCode,
    this.errorMessage,
  });

  final StoreProductDto? item;
  final String? errorCode;
  final String? errorMessage;

  bool get isSuccess => item != null;
  bool get isRestrictedBlocked => errorCode == 'RESTRICTED_ITEM_BLOCKED';
}

class ItemsController extends StateNotifier<ItemsState> {
  ItemsController({
    required OwnerApiGateway api,
    required OwnerDatabase database,
    required OfflineSyncEngine syncEngine,
    required SafeLogger logger,
    String? storeId,
  })  : _api = api,
        _db = database,
        _syncEngine = syncEngine,
        _logger = logger,
        super(ItemsState(storeId: storeId)) {
    if (storeId != null && storeId.isNotEmpty) {
      unawaited(_bootstrap(storeId));
    }
  }

  final OwnerApiGateway _api;
  final OwnerDatabase _db;
  final OfflineSyncEngine _syncEngine;
  final SafeLogger _logger;

  Future<void> _bootstrap(String storeId) async {
    await _reloadLocalCatalog(storeId);
    await refreshFromServer();
  }

  Future<void> _reloadLocalCatalog(String storeId) async {
    final allRows = await _db.searchStoreProducts(storeId);
    final filteredRows = await _db.searchStoreProducts(
      storeId,
      query: state.searchQuery,
      categoryId: state.selectedCategoryId,
    );
    final pendingCount = await _db.countPendingMutations(storeId);
    if (!mounted) return;

    final categoryMap = <String, String>{};
    for (final row in allRows) {
      if (row.categoryId.isNotEmpty && !categoryMap.containsKey(row.categoryId)) {
        categoryMap[row.categoryId] =
            row.categoryNameEn ?? row.categoryId;
      }
    }
    final categories = categoryMap.entries
        .map((e) => (id: e.key, name: e.value))
        .toList()
      ..sort((a, b) => a.name.compareTo(b.name));

    state = state.copyWith(
      items: filteredRows.map(_db.decodeStoreProductRow).toList(),
      allCategories: categories,
      pendingSyncCount: pendingCount,
    );
  }

  Future<void> setSearchQuery(String query) async {
    state = state.copyWith(searchQuery: query);
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) return;
    await _reloadLocalCatalog(storeId);
  }

  Future<void> setCategoryFilter(String? categoryId) async {
    state = state.copyWith(
      selectedCategoryId: categoryId,
      clearCategoryFilter: categoryId == null,
    );
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) return;
    await _reloadLocalCatalog(storeId);
  }

  Future<void> refreshFromServer() async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty || !mounted) return;

    state = state.copyWith(isLoading: true, clearError: true);
    try {
      await _syncEngine.drainMutationQueue(storeId);
      final pull = await _syncEngine.pullCatalogDelta(storeId);
      if (pull.skippedOffline) {
        // Fallback: if local cache is empty and online check returned false, try direct pull safely.
        final local = await _db.searchStoreProducts(storeId);
        if (local.isEmpty) {
          try {
            final page = await _api.listStoreItems(limit: 100);
            if (page.items.isNotEmpty) {
              await _db.upsertStoreProductsFromServer(storeId, page.items);
            }
          } catch (_) {
            // Stay cleanly offline with cached items.
          }
        }
      }
      await _reloadLocalCatalog(storeId);
      if (mounted) {
        state = state.copyWith(isLoading: false);
      }
    } on OwnerApiException catch (err) {
      _logger.warn('Failed to refresh store items', {
        'code': err.code,
        'status': err.statusCode,
      });
      await _reloadLocalCatalog(storeId);
      if (mounted) {
        state = state.copyWith(isLoading: false, errorMessage: err.message);
      }
    } catch (_) {
      await _reloadLocalCatalog(storeId);
      if (mounted) {
        state = state.copyWith(isLoading: false);
      }
    }
  }

  Future<void> toggleStock(StoreProductDto item, bool inStock) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) return;

    await _syncEngine.queueStockToggle(
      storeId: storeId,
      storeProductId: item.id,
      inStock: inStock,
    );
    await _reloadLocalCatalog(storeId);
  }

  Future<void> updatePrice(StoreProductDto item, int pricePaise) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty || pricePaise <= 0) return;

    await _syncEngine.queuePriceUpdate(
      storeId: storeId,
      storeProductId: item.id,
      pricePaise: pricePaise,
    );
    await _reloadLocalCatalog(storeId);
  }

  Future<void> updateWeightSteps(
    StoreProductDto item,
    List<int> weightStepsGrams,
  ) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty || weightStepsGrams.isEmpty) return;

    final sorted = List<int>.from(weightStepsGrams)..sort();
    await _syncEngine.queueWeightStepsUpdate(
      storeId: storeId,
      storeProductId: item.id,
      weightStepsGrams: sorted,
    );
    await _reloadLocalCatalog(storeId);
  }

  Future<List<MasterCatalogItem>> searchMasterCatalog({String? query}) async {
    try {
      return await _api.listMasterCatalog(query: query, limit: 50);
    } on OwnerApiException catch (err) {
      _logger.warn('Master catalog search failed', {'code': err.code});
      rethrow;
    }
  }

  Future<bool> addMasterItem(MasterCatalogItem item) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) return false;

    state = state.copyWith(isSaving: true, clearError: true);
    try {
      await _api.bulkAddCatalog(masterProductIds: [item.id]);
      final localDto = StoreProductDto(
        id: 'sp-${item.id}',
        storeId: storeId,
        masterProductId: item.id,
        categoryId: item.categoryId,
        categoryNameEn: item.category?.nameEn,
        categoryNameKn: item.category?.nameKn,
        nameEn: item.nameEn,
        nameKn: item.nameKn,
        brand: item.brand,
        packSizeLabel: item.packSizeLabel,
        imageUrl: item.imageUrl,
        pricePaise: item.mrpPaise,
        mrpPaise: item.mrpPaise,
        unitType: item.unitType,
        weightStepsGrams: item.unitType == 'PACKED'
            ? const []
            : const [250, 500, 1000],
        inStock: true,
        isFeatured: false,
        reviewStatus: 'APPROVED',
        updatedAt: DateTime.now().toUtc(),
      );
      await _db.upsertSingleStoreProduct(storeId, localDto);
      await _reloadLocalCatalog(storeId);
      if (mounted) {
        state = state.copyWith(isSaving: false);
      }
      return true;
    } on OwnerApiException catch (err) {
      _logger.warn('Add from master catalog failed', {
        'code': err.code,
        'status': err.statusCode,
      });
      if (mounted) {
        state = state.copyWith(isSaving: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (mounted) {
        state = state.copyWith(isSaving: false);
      }
      return false;
    }
  }

  Future<CustomItemSaveResult> createCustomItem(
    CreateCustomItemRequest request,
  ) async {
    final storeId = state.storeId;
    if (storeId == null || storeId.isEmpty) {
      return const CustomItemSaveResult(errorMessage: 'Store not loaded.');
    }

    state = state.copyWith(isSaving: true, clearError: true);
    try {
      final result = await _api.createCustomItem(request);
      await _db.upsertSingleStoreProduct(storeId, result.item);
      await _reloadLocalCatalog(storeId);
      if (mounted) {
        state = state.copyWith(isSaving: false);
      }
      return CustomItemSaveResult(item: result.item);
    } on OwnerApiException catch (err) {
      _logger.warn('Create custom item rejected', {
        'code': err.code,
        'status': err.statusCode,
      });
      if (mounted) {
        state = state.copyWith(isSaving: false, errorMessage: err.message);
      }
      return CustomItemSaveResult(
        errorCode: err.code,
        errorMessage: err.message,
      );
    } catch (_) {
      if (mounted) {
        state = state.copyWith(isSaving: false);
      }
      return const CustomItemSaveResult(
        errorMessage: 'Could not add custom item right now. Please try again.',
      );
    }
  }
}
