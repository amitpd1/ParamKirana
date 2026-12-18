import 'dart:async';
import 'dart:typed_data';

import 'package:paramkirana_owner/core/alerts/order_alarm_bridge.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_models.dart';
import 'package:paramkirana_owner/core/feature_flags.dart';
import 'package:paramkirana_owner/core/formatters/indian_formatters.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/network/owner_api_client.dart';
import 'package:paramkirana_owner/features/auth/sms_retriever_service.dart';
import 'package:paramkirana_owner/features/onboarding/onboarding_services.dart';
import 'package:paramkirana_owner/features/orders/order_share_service.dart';

class RecordedStoreItemPatch {
  const RecordedStoreItemPatch({
    required this.storeProductId,
    required this.patch,
  });

  final String storeProductId;
  final Map<String, dynamic> patch;
}

class FakeOwnerApiGateway implements OwnerApiGateway {
  FakeOwnerApiGateway({
    this.verifyReturnsStoreId,
    this.masterCatalog = const [],
    this.ownerStoreOverview,
    this.storeItemPages = const [],
    this.ordersPages = const [],
  });

  String? verifyReturnsStoreId;
  List<MasterCatalogItem> masterCatalog;
  OwnerStoreOverview? ownerStoreOverview;
  List<CatalogDeltaPage> storeItemPages;
  List<OwnerOrdersPage> ordersPages;

  final List<String> requestedOtpPhones = [];
  final List<Map<String, dynamic>> verifiedOtpPayloads = [];
  final List<CreateStoreRequest> createdStoreRequests = [];
  final List<Map<String, dynamic>> bulkAddCalls = [];
  final List<RecordedStoreItemPatch> itemPatches = [];
  final List<Map<String, dynamic>> storePatches = [];
  final List<String?> listStoreItemsUpdatedSinceArgs = [];
  final List<Map<String, dynamic>> acceptOrderCalls = [];
  final List<Map<String, dynamic>> rejectOrderCalls = [];
  final List<Map<String, dynamic>> editOrderItemsCalls = [];
  final List<Map<String, dynamic>> transitionStatusCalls = [];
  final List<Map<String, dynamic>> paymentReceivedCalls = [];
  final List<CreateCustomItemRequest> customItemRequests = [];
  final List<Map<String, dynamic>> registeredDeviceTokens = [];
  final List<Map<String, dynamic>> executedAgentActions = [];
  bool? agentEnabledOverride;
  Future<AgentExecuteResponseDto> Function({
    required String toolName,
    required Map<String, Object?> arguments,
    required bool confirmedByOwner,
    required String agentActionId,
    required bool highRiskOverride,
  })? onExecuteAgentTool;
  int dataExportCalls = 0;
  int deleteAccountCalls = 0;
  TodayStoreSummary? dailySummaryOverride;
  int uploadedImageCount = 0;
  bool loggedOut = false;

  final Map<String, OwnerOrderDto> ordersById = {};

  Future<OwnerOrderDto> Function(String orderId, int estimatedReadyMinutes)?
      onAcceptOrder;
  Future<OwnerOrderDto> Function(String orderId, String reason)? onRejectOrder;
  Future<OrderItemsEditResult> Function(
    String orderId,
    List<OrderItemEditPatch> updates,
  )? onEditOrderItems;
  Future<OrderStatusTransitionResult> Function(
    String orderId,
    String toStatus,
    String? reason,
  )? onTransitionOrderStatus;
  Future<PaymentReceivedResult> Function(
    String orderId,
    String? method,
    int? amountPaise,
  )? onMarkPaymentReceived;

  Future<StoreProductDto> Function(
    String storeProductId,
    Map<String, dynamic> patch,
  )? onUpdateStoreItem;

  Future<CreateCustomItemResult> Function(CreateCustomItemRequest request)?
      onCreateCustomItem;

  Future<CatalogDeltaPage> Function(String? updatedSinceIso, String? cursor)?
      onListStoreItems;

  @override
  Future<int> requestOtp({
    required String phone,
    String purpose = 'LOGIN',
    String roleHint = 'OWNER',
  }) async {
    requestedOtpPhones.add(phone);
    return 300;
  }

  @override
  Future<AuthSession> verifyOtp({
    required String phone,
    required String code,
    required String deviceId,
    required String language,
    String consentVersion = '1.0',
    String platform = 'ANDROID',
    String? name,
  }) async {
    verifiedOtpPayloads.add({
      'phone': phone,
      'code': code,
      'deviceId': deviceId,
      'language': language,
      'consentVersion': consentVersion,
      'platform': platform,
    });
    return AuthSession(
      accessToken: 'access-token-initial',
      refreshToken: 'refresh-token-initial',
      deviceId: deviceId,
      user: AuthUser(
        id: 'user-1',
        role: verifyReturnsStoreId != null ? 'OWNER' : 'CUSTOMER',
        phoneMasked: maskPhone(phone),
        storeId: verifyReturnsStoreId,
      ),
    );
  }

  @override
  Future<void> logout() async {
    loggedOut = true;
  }

  @override
  Future<Map<String, dynamic>> exportPersonalData() async {
    dataExportCalls += 1;
    final store = ownerStoreOverview?.store ?? sampleStoreProfile();
    return {
      'exportedAtUtc': DateTime.utc(2026, 12, 16, 10, 0).toIso8601String(),
      'user': {
        'id': 'owner-1',
        'role': 'OWNER',
        'phoneMasked': '98XXXX3210',
      },
      'ownedStores': [
        {'id': store.id, 'slug': store.slug, 'name': store.name},
      ],
      'consents': [
        {'purpose': 'PRIVACY_POLICY', 'version': '1.0', 'granted': true},
      ],
    };
  }

  @override
  Future<void> deleteAccount() async {
    deleteAccountCalls += 1;
  }

  @override
  Future<void> registerDeviceToken({
    required String deviceId,
    required String fcmToken,
    String platform = 'ANDROID',
    int? ramMb,
    int? androidApiLevel,
    String? abi,
    String? manufacturer,
  }) async {
    registeredDeviceTokens.add({
      'deviceId': deviceId,
      'fcmToken': fcmToken,
      'platform': platform,
      if (ramMb != null) 'ramMb': ramMb,
      if (androidApiLevel != null) 'androidApiLevel': androidApiLevel,
      if (abi != null) 'abi': abi,
      if (manufacturer != null) 'manufacturer': manufacturer,
    });
  }

  @override
  Future<CreateStoreResult> createStore(CreateStoreRequest request) async {
    createdStoreRequests.add(request);
    final slug = slugifyStoreName(request.name);
    final store = OwnerStoreProfile(
      id: 'store-new-1',
      slug: slug,
      name: request.name,
      vertical: request.vertical,
      status: 'PENDING_VERIFICATION',
      isOpenNow: true,
      addressLine: request.addressLine,
      landmark: request.landmark,
      city: request.city,
      pincode: request.pincode,
      lat: request.lat,
      lng: request.lng,
      upiId: request.upiId,
      upiPayeeName: request.upiPayeeName,
      fssaiNumber: request.fssaiNumber,
      supportsPickup: request.supportsPickup,
      supportsDelivery: request.supportsDelivery,
      deliveryPincodes: request.deliveryPincodes,
      minOrderPaise: request.minOrderPaise,
      deliveryFeePaise: request.deliveryFeePaise,
      defaultLanguage: request.defaultLanguage,
      hours: request.hoursJson,
    );
    ownerStoreOverview = OwnerStoreOverview(
      store: store,
      featureFlags: const OwnerFeatureFlags(aiAssistantEnabled: false),
      todaySummary: const TodayStoreSummary(
        dateIst: '2026-12-13',
        totalOrders: 0,
        acceptedOrders: 0,
        deliveredOrders: 0,
        grossSalesPaise: 0,
        pendingPaymentCount: 0,
      ),
    );
    return CreateStoreResult(
      store: store,
      accessToken: 'access-token-owner-upgraded',
    );
  }

  @override
  Future<OwnerStoreOverview> getOwnerStore() async {
    if (ownerStoreOverview != null) {
      return ownerStoreOverview!;
    }
    return OwnerStoreOverview(
      store: sampleStoreProfile(),
      featureFlags: const OwnerFeatureFlags(aiAssistantEnabled: false),
      todaySummary: const TodayStoreSummary(
        dateIst: '2026-12-13',
        totalOrders: 0,
        acceptedOrders: 0,
        deliveredOrders: 0,
        grossSalesPaise: 0,
        pendingPaymentCount: 0,
      ),
    );
  }

  @override
  Future<OwnerStoreProfile> updateOwnerStore(
    Map<String, dynamic> patch,
  ) async {
    storePatches.add(patch);
    final base = ownerStoreOverview?.store ?? sampleStoreProfile();
    final updated = OwnerStoreProfile(
      id: base.id,
      slug: base.slug,
      name: (patch['name'] as String?) ?? base.name,
      vertical: base.vertical,
      status: base.status,
      isOpenNow: (patch['isOpenNow'] as bool?) ?? base.isOpenNow,
      addressLine: (patch['addressLine'] as String?) ?? base.addressLine,
      landmark: patch.containsKey('landmark')
          ? patch['landmark'] as String?
          : base.landmark,
      city: (patch['city'] as String?) ?? base.city,
      pincode: (patch['pincode'] as String?) ?? base.pincode,
      tagline: patch.containsKey('tagline')
          ? patch['tagline'] as String?
          : base.tagline,
      upiId: patch.containsKey('upiId')
          ? patch['upiId'] as String?
          : base.upiId,
      upiPayeeName: patch.containsKey('upiPayeeName')
          ? patch['upiPayeeName'] as String?
          : base.upiPayeeName,
      fssaiNumber: patch.containsKey('fssaiNumber')
          ? patch['fssaiNumber'] as String?
          : base.fssaiNumber,
      supportsPickup:
          (patch['supportsPickup'] as bool?) ?? base.supportsPickup,
      supportsDelivery:
          (patch['supportsDelivery'] as bool?) ?? base.supportsDelivery,
      deliveryPincodes: (patch['deliveryPincodes'] as List<dynamic>?)
              ?.map((e) => e.toString())
              .toList() ??
          base.deliveryPincodes,
      minOrderPaise:
          (patch['minOrderPaise'] as int?) ?? base.minOrderPaise,
      deliveryFeePaise:
          (patch['deliveryFeePaise'] as int?) ?? base.deliveryFeePaise,
      defaultLanguage:
          (patch['defaultLanguage'] as String?) ?? base.defaultLanguage,
      logoUrl: (patch['logoUrl'] as String?) ?? base.logoUrl,
      hours: patch['hoursJson'] is Map<String, dynamic>
          ? StoreHours.fromJson(patch['hoursJson'] as Map<String, dynamic>)
          : base.hours,
    );
    if (ownerStoreOverview != null) {
      ownerStoreOverview = ownerStoreOverview!.copyWith(store: updated);
    }
    return updated;
  }

  @override
  Future<String> uploadCatalogImage({
    required List<int> bytes,
    required String fileName,
  }) async {
    uploadedImageCount += 1;
    return '/uploads/stores/store-new-1/$fileName';
  }

  @override
  Future<List<MasterCatalogItem>> listMasterCatalog({
    String? categoryId,
    String? query,
    String? cursor,
    int limit = 50,
  }) async {
    return masterCatalog;
  }

  @override
  Future<BulkAddCatalogResult> bulkAddCatalog({
    required List<String> masterProductIds,
    int defaultDiscountPercent = 0,
  }) async {
    bulkAddCalls.add({
      'masterProductIds': List<String>.from(masterProductIds),
      'defaultDiscountPercent': defaultDiscountPercent,
    });
    final storeId = ownerStoreOverview?.store.id ?? 'store-1';
    final created = <StoreProductDto>[];
    for (var i = 0; i < masterProductIds.length; i++) {
      final masterId = masterProductIds[i];
      MasterCatalogItem? master;
      for (final candidate in masterCatalog) {
        if (candidate.id == masterId) {
          master = candidate;
          break;
        }
      }
      final suffix =
          (bulkAddCalls.length * 100 + i + 1).toString().padLeft(12, '0');
      final serverId = '11111111-1111-4111-8111-$suffix';
      final mrp = master?.mrpPaise ?? 5000;
      final discounted =
          ((mrp * (100 - defaultDiscountPercent)) / 100).round();
      created.add(
        StoreProductDto(
          id: serverId,
          storeId: storeId,
          masterProductId: masterId,
          categoryId: master?.categoryId ?? 'cat-staples',
          categoryNameEn: master?.category?.nameEn ?? 'Staples',
          categoryNameKn: master?.category?.nameKn,
          nameEn: master?.nameEn ?? 'Master Item $masterId',
          nameKn: master?.nameKn,
          brand: master?.brand,
          packSizeLabel: master?.packSizeLabel,
          imageUrl: master?.imageUrl,
          pricePaise: discounted > 0 ? discounted : mrp,
          mrpPaise: mrp,
          unitType: master?.unitType ?? 'PACKED',
          weightStepsGrams: (master?.unitType ?? 'PACKED') == 'PACKED'
              ? const []
              : const [250, 500, 1000],
          inStock: true,
          isFeatured: false,
          reviewStatus: 'APPROVED',
          updatedAt: DateTime.utc(2026, 12, 14, 6, 0),
        ),
      );
    }
    return BulkAddCatalogResult(
      addedCount: created.length,
      skippedCount: 0,
      items: created,
    );
  }

  @override
  Future<CatalogDeltaPage> listStoreItems({
    String? updatedSinceIso,
    String? cursor,
    int limit = 100,
  }) async {
    listStoreItemsUpdatedSinceArgs.add(updatedSinceIso);
    if (onListStoreItems != null) {
      return onListStoreItems!(updatedSinceIso, cursor);
    }
    if (storeItemPages.isEmpty) {
      return CatalogDeltaPage(
        items: const [],
        serverTime: DateTime.utc(2026, 12, 13, 6, 0),
      );
    }
    return storeItemPages.first;
  }

  @override
  Future<StoreProductDto> updateStoreItem({
    required String storeProductId,
    required Map<String, dynamic> patch,
  }) async {
    itemPatches.add(
      RecordedStoreItemPatch(
        storeProductId: storeProductId,
        patch: Map<String, dynamic>.from(patch),
      ),
    );
    if (onUpdateStoreItem != null) {
      return onUpdateStoreItem!(storeProductId, patch);
    }
    return sampleStoreProduct(
      id: storeProductId,
      pricePaise: (patch['pricePaise'] as int?) ?? 3000,
      inStock: (patch['inStock'] as bool?) ?? true,
    );
  }

  @override
  Future<CreateCustomItemResult> createCustomItem(
    CreateCustomItemRequest request,
  ) async {
    customItemRequests.add(request);
    if (onCreateCustomItem != null) {
      return onCreateCustomItem!(request);
    }
    final lower = request.nameEn.toLowerCase();
    const blockedTerms = [
      'cigarette',
      'tobacco',
      'gold flake',
      'marlboro',
      'vape',
      'alcohol',
      'beer',
      'whisky',
      'paracetamol',
    ];
    if (blockedTerms.any(lower.contains)) {
      throw const OwnerApiException(
        message:
            'This item is restricted (tobacco, alcohol, or medicine) and cannot be sold on ParamKirana.',
        statusCode: 422,
        code: 'RESTRICTED_ITEM_BLOCKED',
      );
    }
    final created = StoreProductDto(
      id: 'sp-custom-${customItemRequests.length}',
      storeId: ownerStoreOverview?.store.id ?? 'store-1',
      categoryId: request.categoryId,
      categoryNameEn: 'Custom',
      nameEn: request.nameEn,
      nameKn: request.nameKn,
      pricePaise: request.pricePaise,
      mrpPaise: request.mrpPaise ?? request.pricePaise,
      unitType: request.unitType,
      weightStepsGrams: request.weightStepsGrams ?? const [],
      inStock: true,
      isFeatured: false,
      reviewStatus: 'PENDING_REVIEW',
      imageUrl: request.imageUrl,
      updatedAt: DateTime.utc(2026, 12, 14, 6, 0),
    );
    return CreateCustomItemResult(item: created);
  }

  @override
  Future<TodayStoreSummary> getDailySummary({String? dateIst}) async {
    if (dailySummaryOverride != null) {
      return dailySummaryOverride!;
    }
    return ownerStoreOverview?.todaySummary ??
        const TodayStoreSummary(
          dateIst: '2026-12-14',
          totalOrders: 6,
          acceptedOrders: 5,
          deliveredOrders: 4,
          grossSalesPaise: 148500,
          pendingPaymentCount: 1,
        );
  }

  @override
  Future<OwnerOrdersPage> listOrders({
    String? status,
    String? dateIst,
    String? cursor,
    int limit = 50,
  }) async {
    if (ordersById.isNotEmpty) {
      return OwnerOrdersPage(orders: ordersById.values.toList());
    }
    if (ordersPages.isEmpty) {
      return const OwnerOrdersPage(orders: []);
    }
    return ordersPages.first;
  }

  @override
  Future<OwnerOrderDto> getOrderDetail(String orderId) async {
    final existing = ordersById[orderId];
    if (existing != null) {
      return existing;
    }
    throw const OwnerApiException(
      message: 'Order not found',
      statusCode: 404,
      code: 'ORDER_NOT_FOUND',
    );
  }

  @override
  Future<OwnerOrderDto> acceptOrder({
    required String orderId,
    required int estimatedReadyMinutes,
  }) async {
    acceptOrderCalls.add({
      'orderId': orderId,
      'estimatedReadyMinutes': estimatedReadyMinutes,
    });
    if (onAcceptOrder != null) {
      return onAcceptOrder!(orderId, estimatedReadyMinutes);
    }
    final existing = ordersById[orderId] ?? sampleOwnerOrder(id: orderId);
    final updated = existing.copyWith(
      status: 'ACCEPTED',
      estimatedReadyMinutes: estimatedReadyMinutes,
      acceptedAt: DateTime.utc(2026, 12, 14, 5, 0),
    );
    ordersById[orderId] = updated;
    // Simulate real server returning header-only order without items
    return updated.copyWith(items: const []);
  }

  @override
  Future<OwnerOrderDto> rejectOrder({
    required String orderId,
    required String reason,
  }) async {
    rejectOrderCalls.add({'orderId': orderId, 'reason': reason});
    if (onRejectOrder != null) {
      return onRejectOrder!(orderId, reason);
    }
    final existing = ordersById[orderId] ?? sampleOwnerOrder(id: orderId);
    final updated = existing.copyWith(
      status: 'REJECTED',
      completedAt: DateTime.utc(2026, 12, 14, 5, 1),
    );
    ordersById[orderId] = updated;
    return updated.copyWith(items: const []);
  }

  @override
  Future<OrderItemsEditResult> editOrderItems({
    required String orderId,
    required List<OrderItemEditPatch> updates,
  }) async {
    editOrderItemsCalls.add({
      'orderId': orderId,
      'updates': updates.map((u) => u.toJson()).toList(),
    });
    if (onEditOrderItems != null) {
      return onEditOrderItems!(orderId, updates);
    }
    final existing = ordersById[orderId] ?? sampleOwnerOrder(id: orderId);
    final updateMap = {for (final u in updates) u.orderItemId: u};
    final updatedItems = existing.typedItems.map((item) {
      final patch = updateMap[item.id];
      if (patch == null) return item;
      if (patch.status == 'UNAVAILABLE_REMOVED') {
        return OwnerOrderItemDto(
          id: item.id,
          storeProductId: item.storeProductId,
          nameSnapshotEn: item.nameSnapshotEn,
          quantity: 0,
          weightGrams: item.weightGrams,
          unitPricePaise: item.unitPricePaise,
          lineTotalPaise: 0,
          status: 'UNAVAILABLE_REMOVED',
        );
      }
      final nextQty = patch.quantity ?? item.quantity;
      return OwnerOrderItemDto(
        id: item.id,
        storeProductId: item.storeProductId,
        nameSnapshotEn: item.nameSnapshotEn,
        quantity: nextQty,
        weightGrams: item.weightGrams,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.unitPricePaise * nextQty,
        status: patch.status,
      );
    }).toList();

    final newSubtotal = updatedItems
        .where((i) => !i.isRemoved)
        .fold<int>(0, (sum, i) => sum + i.lineTotalPaise);
    final newTotal = newSubtotal + existing.deliveryFeePaise;
    final activeCount = updatedItems.where((i) => !i.isRemoved).length;
    final updatedOrder = existing.copyWith(
      subtotalPaise: newSubtotal,
      totalPaise: newTotal,
      itemCount: activeCount,
      items: updatedItems.map((i) => i.toJson()).toList(),
    );
    ordersById[orderId] = updatedOrder;
    return OrderItemsEditResult(
      order: updatedOrder,
      items: updatedItems,
      removedCount:
          updates.where((u) => u.status == 'UNAVAILABLE_REMOVED').length,
      adjustedCount:
          updates.where((u) => u.status == 'QUANTITY_ADJUSTED').length,
    );
  }

  @override
  Future<OrderStatusTransitionResult> transitionOrderStatus({
    required String orderId,
    required String toStatus,
    String? reason,
  }) async {
    transitionStatusCalls.add({
      'orderId': orderId,
      'toStatus': toStatus,
      if (reason != null) 'reason': reason,
    });
    if (onTransitionOrderStatus != null) {
      return onTransitionOrderStatus!(orderId, toStatus, reason);
    }
    final existing = ordersById[orderId] ?? sampleOwnerOrder(id: orderId);
    final updated = existing.copyWith(
      status: toStatus,
      hasActiveDeliveryLink: toStatus == 'OUT_FOR_DELIVERY',
      completedAt: toStatus == 'DELIVERED'
          ? DateTime.utc(2026, 12, 14, 5, 30)
          : existing.completedAt,
    );
    ordersById[orderId] = updated;
    final link = toStatus == 'OUT_FOR_DELIVERY'
        ? DeliveryHelperLinkDto(
            token: 'signed-delivery-token-abc',
            path: '/d/signed-delivery-token-abc',
            expiresAt: DateTime.utc(2026, 12, 15, 5, 30),
          )
        : null;
    return OrderStatusTransitionResult(
      order: updated.copyWith(items: const []),
      deliveryLink: link,
    );
  }

  @override
  Future<PaymentReceivedResult> markPaymentReceived({
    required String orderId,
    String? method,
    int? amountPaise,
  }) async {
    paymentReceivedCalls.add({
      'orderId': orderId,
      if (method != null) 'method': method,
      if (amountPaise != null) 'amountPaise': amountPaise,
    });
    if (onMarkPaymentReceived != null) {
      return onMarkPaymentReceived!(orderId, method, amountPaise);
    }
    final existing = ordersById[orderId] ?? sampleOwnerOrder(id: orderId);
    final updated = existing.copyWith(
      paymentStatus: 'RECEIVED',
      paymentMethod: method ?? existing.paymentMethod,
    );
    ordersById[orderId] = updated;
    return PaymentReceivedResult(
      order: updated.copyWith(items: const []),
      alreadyConfirmed: false,
    );
  }

  @override
  Future<AgentGatewayConfigDto> getAgentConfig() async {
    final enabled = agentEnabledOverride ??
        ownerStoreOverview?.featureFlags.aiAssistantEnabled ??
        false;
    return AgentGatewayConfigDto(enabled: enabled);
  }

  @override
  Future<AgentExecuteResponseDto> executeAgentTool({
    required String toolName,
    required Map<String, Object?> arguments,
    required bool confirmedByOwner,
    required String agentActionId,
    bool highRiskOverride = false,
  }) async {
    executedAgentActions.add({
      'toolName': toolName,
      'arguments': Map<String, Object?>.from(arguments),
      'confirmedByOwner': confirmedByOwner,
      'agentActionId': agentActionId,
      'highRiskOverride': highRiskOverride,
    });
    if (onExecuteAgentTool != null) {
      return onExecuteAgentTool!(
        toolName: toolName,
        arguments: arguments,
        confirmedByOwner: confirmedByOwner,
        agentActionId: agentActionId,
        highRiskOverride: highRiskOverride,
      );
    }
    final enabled = agentEnabledOverride ??
        ownerStoreOverview?.featureFlags.aiAssistantEnabled ??
        false;
    if (!enabled) {
      throw const OwnerApiException(
        message: 'The AI assistant is currently disabled for this store.',
        statusCode: 403,
        code: 'FEATURE_DISABLED',
      );
    }
    if (!confirmedByOwner) {
      throw const OwnerApiException(
        message: 'Mutating agent actions require explicit confirmedByOwner: true.',
        statusCode: 400,
        code: 'OWNER_CONFIRMATION_REQUIRED',
      );
    }
    if (toolName == 'toggle_store_open_status' &&
        arguments['isOpenNow'] is bool &&
        ownerStoreOverview != null) {
      ownerStoreOverview = ownerStoreOverview!.copyWith(
        store: ownerStoreOverview!.store.copyWith(
          isOpenNow: arguments['isOpenNow'] as bool,
        ),
      );
    }
    return AgentExecuteResponseDto(
      executed: true,
      replayed: false,
      agentActionId: agentActionId,
      toolName: toolName,
      auditLogId: 'audit-${executedAgentActions.length}',
      result: Map<String, dynamic>.from(arguments),
    );
  }
}

class FakeSmsRetrieverService implements SmsRetrieverService {
  FakeSmsRetrieverService({this.codeToEmit});

  final String? codeToEmit;
  bool cancelled = false;

  @override
  Future<String?> listenForOtpCode({
    Duration timeout = const Duration(minutes: 5),
  }) async {
    if (codeToEmit == null) return null;
    await Future<void>.delayed(const Duration(milliseconds: 10));
    return cancelled ? null : codeToEmit;
  }

  @override
  void cancel() {
    cancelled = true;
  }
}

class FakeShopPhotoPicker implements ShopPhotoPicker {
  FakeShopPhotoPicker({this.photoToReturn});

  final ShopPhotoData? photoToReturn;

  @override
  Future<ShopPhotoData?> pickShopPhoto() async => photoToReturn;
}

class FakeLocationCaptureService implements LocationCaptureService {
  FakeLocationCaptureService({this.pinToReturn});

  final GpsPin? pinToReturn;

  @override
  Future<GpsPin?> captureCurrentLocation() async => pinToReturn;
}

class FakeOrderAlarmBridge implements OrderAlarmBridge {
  FakeOrderAlarmBridge({
    this.healthStatus = const AlertHealthStatus.healthyDefault(),
    this.ringing = false,
    this.activeOrder,
    this.pushRegistrationInfo = const DevicePushRegistrationInfo(
      fcmToken: 'fcm-test-device-token-123456',
      ramMb: 4096,
      androidApiLevel: 34,
      abi: 'arm64-v8a',
      manufacturer: 'Xiaomi',
    ),
  });

  AlertHealthStatus healthStatus;
  bool ringing;
  OrderAlarmPayload? activeOrder;
  DevicePushRegistrationInfo pushRegistrationInfo;

  final List<OrderAlarmPayload> startedAlarms = [];
  final List<String?> stoppedOrderIds = [];
  int openAutostartCalls = 0;
  int requestIgnoreBatteryCalls = 0;
  int openNotificationCalls = 0;
  int openBatteryCalls = 0;
  int checkHealthCalls = 0;

  final StreamController<OrderAlarmPayload> _incomingController =
      StreamController<OrderAlarmPayload>.broadcast();
  final StreamController<OrderAlarmCancellation> _cancelledController =
      StreamController<OrderAlarmCancellation>.broadcast();
  final StreamController<String> _fcmTokenController =
      StreamController<String>.broadcast();

  void emitIncomingAlert(OrderAlarmPayload payload) {
    ringing = true;
    activeOrder = payload;
    _incomingController.add(payload);
  }

  void emitAlarmCancelled({String? orderId, String? reason}) {
    ringing = false;
    activeOrder = null;
    _cancelledController.add(
      OrderAlarmCancellation(orderId: orderId, reason: reason),
    );
  }

  void emitFcmTokenRefresh(String token) {
    pushRegistrationInfo = DevicePushRegistrationInfo(
      fcmToken: token,
      ramMb: pushRegistrationInfo.ramMb,
      androidApiLevel: pushRegistrationInfo.androidApiLevel,
      abi: pushRegistrationInfo.abi,
      manufacturer: pushRegistrationInfo.manufacturer,
    );
    _fcmTokenController.add(token);
  }

  @override
  Stream<OrderAlarmPayload> get incomingOrderAlerts =>
      _incomingController.stream;

  @override
  Stream<OrderAlarmCancellation> get alarmCancelledEvents =>
      _cancelledController.stream;

  @override
  Stream<String> get fcmTokenRefreshes => _fcmTokenController.stream;

  @override
  Future<bool> startAlarm(OrderAlarmPayload payload) async {
    startedAlarms.add(payload);
    ringing = true;
    activeOrder = payload;
    return true;
  }

  @override
  Future<bool> stopAlarm({String? orderId, String? reason}) async {
    stoppedOrderIds.add(orderId);
    ringing = false;
    activeOrder = null;
    return true;
  }

  @override
  Future<bool> isAlarmRinging() async => ringing;

  @override
  Future<OrderAlarmPayload?> getActiveAlarmOrder() async => activeOrder;

  @override
  Future<AlertHealthStatus> checkBatteryOptimization() async {
    checkHealthCalls += 1;
    return healthStatus;
  }

  @override
  Future<bool> requestIgnoreBatteryOptimization() async {
    requestIgnoreBatteryCalls += 1;
    return true;
  }

  @override
  Future<bool> openOemAutostartSettings() async {
    openAutostartCalls += 1;
    return true;
  }

  @override
  Future<bool> openNotificationSettings() async {
    openNotificationCalls += 1;
    return true;
  }

  @override
  Future<bool> openBatterySettings() async {
    openBatteryCalls += 1;
    return true;
  }

  @override
  Future<DevicePushRegistrationInfo> getDevicePushRegistrationInfo() async {
    return pushRegistrationInfo;
  }

  @override
  void dispose() {
    unawaited(_incomingController.close());
    unawaited(_cancelledController.close());
    unawaited(_fcmTokenController.close());
  }
}

class FakeOrderShareService implements OrderShareService {
  FakeOrderShareService({this.nativeLaunched = true});

  final bool nativeLaunched;
  final List<({String text, String? subject})> sharedMessages = [];
  final List<({String text, String? subject})> whatsAppMessages = [];
  final List<({Uint8List pngBytes, String fileName, String? caption})>
      sharedPosters = [];
  final List<String> dialedPhones = [];

  @override
  Future<bool> shareText({required String text, String? subject}) async {
    sharedMessages.add((text: text, subject: subject));
    return nativeLaunched;
  }

  @override
  Future<bool> shareWhatsAppText({
    required String text,
    String? subject,
  }) async {
    whatsAppMessages.add((text: text, subject: subject));
    return nativeLaunched;
  }

  @override
  Future<bool> sharePngPoster({
    required Uint8List pngBytes,
    required String fileName,
    String? caption,
  }) async {
    sharedPosters.add(
      (
        pngBytes: pngBytes,
        fileName: fileName,
        caption: caption,
      ),
    );
    return nativeLaunched;
  }

  @override
  Future<bool> dialPhoneNumber(String phoneNumber) async {
    dialedPhones.add(phoneNumber);
    return nativeLaunched;
  }
}

OwnerOrderDto sampleOwnerOrder({
  String id = 'ord-1',
  String storeId = 'store-1',
  String orderNumber = 'PK-1001',
  String status = 'PLACED',
  String fulfillmentType = 'PICKUP',
  String paymentMethod = 'UPI_DIRECT',
  String paymentStatus = 'PENDING',
  String? customerName = 'Suresh Gowda',
  String? customerPhoneMasked = '98XXXX4321',
  String? pickupCode = '4821',
  int deliveryFeePaise = 0,
  Map<String, dynamic>? addressSnapshot,
  List<OwnerOrderItemDto>? items,
}) {
  final orderItems = items ??
      const [
        OwnerOrderItemDto(
          id: 'oi-1',
          storeProductId: 'sp-1',
          nameSnapshotEn: 'Tata Salt 1 kg',
          quantity: 1,
          unitPricePaise: 2800,
          lineTotalPaise: 2800,
          status: 'ACTIVE',
        ),
        OwnerOrderItemDto(
          id: 'oi-2',
          storeProductId: 'sp-2',
          nameSnapshotEn: 'Toor Dal (Loose)',
          quantity: 2,
          weightGrams: 500,
          unitPricePaise: 8500,
          lineTotalPaise: 17000,
          status: 'ACTIVE',
        ),
      ];
  final subtotal = orderItems
      .where((i) => !i.isRemoved)
      .fold<int>(0, (sum, i) => sum + i.lineTotalPaise);
  return OwnerOrderDto(
    id: id,
    storeId: storeId,
    orderNumber: orderNumber,
    status: status,
    fulfillmentType: fulfillmentType,
    paymentMethod: paymentMethod,
    paymentStatus: paymentStatus,
    subtotalPaise: subtotal,
    deliveryFeePaise: deliveryFeePaise,
    totalPaise: subtotal + deliveryFeePaise,
    itemCount: orderItems.where((i) => !i.isRemoved).length,
    customerName: customerName,
    customerPhoneMasked: customerPhoneMasked,
    pickupCode: pickupCode,
    addressSnapshot: addressSnapshot,
    items: orderItems.map((i) => i.toJson()).toList(),
    placedAt: DateTime.utc(2026, 12, 14, 4, 30),
  );
}

OwnerStoreProfile sampleStoreProfile({
  String id = 'store-1',
  String name = 'Ravi Kirana Stores',
  String slug = 'ravi-kirana-stores',
}) {
  return OwnerStoreProfile(
    id: id,
    slug: slug,
    name: name,
    vertical: 'GROCERY',
    status: 'LIVE',
    isOpenNow: true,
    addressLine: '12 Main Road, Jayanagar',
    city: 'Bengaluru',
    pincode: '560041',
    supportsPickup: true,
    supportsDelivery: true,
    deliveryPincodes: const ['560041'],
    minOrderPaise: 10000,
    deliveryFeePaise: 2000,
    defaultLanguage: 'en',
  );
}

StoreProductDto sampleStoreProduct({
  String id = 'sp-1',
  String storeId = 'store-1',
  String nameEn = 'Tata Salt 1 kg',
  int pricePaise = 2800,
  int mrpPaise = 3000,
  bool inStock = true,
  DateTime? updatedAt,
}) {
  return StoreProductDto(
    id: id,
    storeId: storeId,
    masterProductId: 'mp-$id',
    categoryId: 'cat-salt',
    categoryNameEn: 'Salt & Sugar',
    nameEn: nameEn,
    brand: 'Tata',
    packSizeLabel: '1 kg',
    pricePaise: pricePaise,
    mrpPaise: mrpPaise,
    unitType: 'PACKED',
    weightStepsGrams: const [],
    inStock: inStock,
    isFeatured: false,
    reviewStatus: 'APPROVED',
    updatedAt: updatedAt ?? DateTime.utc(2026, 12, 13, 6, 0),
  );
}

List<MasterCatalogItem> sampleMasterCatalog() {
  const staples = MasterCatalogCategory(
    id: 'cat-staples',
    slug: 'staples-grains',
    nameEn: 'Atta, Rice & Dal',
  );
  const dairy = MasterCatalogCategory(
    id: 'cat-dairy',
    slug: 'dairy-bakery',
    nameEn: 'Milk & Dairy',
  );
  return const [
    MasterCatalogItem(
      id: 'mp-1',
      categoryId: 'cat-staples',
      nameEn: 'Aashirvaad Shudh Chakki Atta',
      packSizeLabel: '5 kg',
      mrpPaise: 27500,
      unitType: 'PACKED',
      category: staples,
    ),
    MasterCatalogItem(
      id: 'mp-2',
      categoryId: 'cat-staples',
      nameEn: 'Tata Salt',
      packSizeLabel: '1 kg',
      mrpPaise: 3000,
      unitType: 'PACKED',
      category: staples,
    ),
    MasterCatalogItem(
      id: 'mp-3',
      categoryId: 'cat-dairy',
      nameEn: 'Nandini Toned Milk',
      packSizeLabel: '500 ml',
      mrpPaise: 2400,
      unitType: 'PACKED',
      category: dairy,
    ),
  ];
}
