import 'dart:async';

import 'package:paramkirana_owner/core/alerts/order_alarm_bridge.dart';
import 'package:paramkirana_owner/core/alerts/order_alarm_models.dart';
import 'package:paramkirana_owner/core/feature_flags.dart';
import 'package:paramkirana_owner/core/formatters/indian_formatters.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/network/owner_api_client.dart';
import 'package:paramkirana_owner/features/auth/sms_retriever_service.dart';
import 'package:paramkirana_owner/features/onboarding/onboarding_services.dart';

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
  int uploadedImageCount = 0;
  bool loggedOut = false;

  Future<StoreProductDto> Function(
    String storeProductId,
    Map<String, dynamic> patch,
  )? onUpdateStoreItem;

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
  Future<void> registerDeviceToken({
    required String deviceId,
    required String fcmToken,
    String platform = 'ANDROID',
    int? ramMb,
    int? androidApiLevel,
    String? abi,
    String? manufacturer,
  }) async {}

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
    return OwnerStoreProfile(
      id: base.id,
      slug: base.slug,
      name: base.name,
      vertical: base.vertical,
      status: base.status,
      isOpenNow: (patch['isOpenNow'] as bool?) ?? base.isOpenNow,
      addressLine: base.addressLine,
      city: base.city,
      pincode: base.pincode,
      supportsPickup: base.supportsPickup,
      supportsDelivery: base.supportsDelivery,
      deliveryPincodes: base.deliveryPincodes,
      minOrderPaise: base.minOrderPaise,
      deliveryFeePaise: base.deliveryFeePaise,
      defaultLanguage: base.defaultLanguage,
      logoUrl: (patch['logoUrl'] as String?) ?? base.logoUrl,
    );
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
  Future<int> bulkAddCatalog({
    required List<String> masterProductIds,
    int defaultDiscountPercent = 0,
  }) async {
    bulkAddCalls.add({
      'masterProductIds': List<String>.from(masterProductIds),
      'defaultDiscountPercent': defaultDiscountPercent,
    });
    return masterProductIds.length;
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
  Future<OwnerOrdersPage> listOrders({
    String? status,
    String? dateIst,
    String? cursor,
    int limit = 50,
  }) async {
    if (ordersPages.isEmpty) {
      return const OwnerOrdersPage(orders: []);
    }
    return ordersPages.first;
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
  });

  AlertHealthStatus healthStatus;
  bool ringing;
  OrderAlarmPayload? activeOrder;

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
  void dispose() {
    unawaited(_incomingController.close());
    unawaited(_cancelledController.close());
    unawaited(_fcmTokenController.close());
  }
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
