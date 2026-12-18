import '../feature_flags.dart';

class AuthUser {
  const AuthUser({
    required this.id,
    required this.role,
    required this.phoneMasked,
    this.name,
    this.storeId,
  });

  final String id;
  final String role;
  final String phoneMasked;
  final String? name;
  final String? storeId;

  AuthUser copyWith({
    String? role,
    String? name,
    String? storeId,
  }) {
    return AuthUser(
      id: id,
      role: role ?? this.role,
      phoneMasked: phoneMasked,
      name: name ?? this.name,
      storeId: storeId ?? this.storeId,
    );
  }

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      role: json['role'] as String? ?? 'CUSTOMER',
      phoneMasked: json['phoneMasked'] as String? ?? 'XXXXXX',
      name: json['name'] as String?,
      storeId: json['storeId'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'role': role,
      'phoneMasked': phoneMasked,
      'name': name,
      'storeId': storeId,
    };
  }
}

class AuthSession {
  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.deviceId,
    required this.user,
  });

  final String accessToken;
  final String refreshToken;
  final String deviceId;
  final AuthUser user;

  AuthSession copyWith({
    String? accessToken,
    String? refreshToken,
    String? deviceId,
    AuthUser? user,
  }) {
    return AuthSession(
      accessToken: accessToken ?? this.accessToken,
      refreshToken: refreshToken ?? this.refreshToken,
      deviceId: deviceId ?? this.deviceId,
      user: user ?? this.user,
    );
  }
}

class StoreDayHours {
  const StoreDayHours({
    required this.open,
    required this.openTime,
    required this.closeTime,
  });

  final bool open;
  final String openTime;
  final String closeTime;

  StoreDayHours copyWith({
    bool? open,
    String? openTime,
    String? closeTime,
  }) {
    return StoreDayHours(
      open: open ?? this.open,
      openTime: openTime ?? this.openTime,
      closeTime: closeTime ?? this.closeTime,
    );
  }

  factory StoreDayHours.fromJson(Map<String, dynamic> json) {
    return StoreDayHours(
      open: json['open'] == true,
      openTime: json['openTime'] as String? ?? '07:00',
      closeTime: json['closeTime'] as String? ?? '22:00',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'open': open,
      'openTime': openTime,
      'closeTime': closeTime,
    };
  }
}

class StoreHours {
  const StoreHours({
    required this.mon,
    required this.tue,
    required this.wed,
    required this.thu,
    required this.fri,
    required this.sat,
    required this.sun,
  });

  final StoreDayHours mon;
  final StoreDayHours tue;
  final StoreDayHours wed;
  final StoreDayHours thu;
  final StoreDayHours fri;
  final StoreDayHours sat;
  final StoreDayHours sun;

  static const StoreHours defaultHours = StoreHours(
    mon: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    tue: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    wed: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    thu: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    fri: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    sat: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
    sun: StoreDayHours(open: true, openTime: '07:00', closeTime: '22:00'),
  );

  Map<String, StoreDayHours> asDayMap() => {
        'mon': mon,
        'tue': tue,
        'wed': wed,
        'thu': thu,
        'fri': fri,
        'sat': sat,
        'sun': sun,
      };

  StoreHours updateDay(String dayKey, StoreDayHours dayHours) {
    return StoreHours(
      mon: dayKey == 'mon' ? dayHours : mon,
      tue: dayKey == 'tue' ? dayHours : tue,
      wed: dayKey == 'wed' ? dayHours : wed,
      thu: dayKey == 'thu' ? dayHours : thu,
      fri: dayKey == 'fri' ? dayHours : fri,
      sat: dayKey == 'sat' ? dayHours : sat,
      sun: dayKey == 'sun' ? dayHours : sun,
    );
  }

  StoreHours applyTimesToOpenDays({
    required String openTime,
    required String closeTime,
  }) {
    StoreDayHours apply(StoreDayHours day) =>
        day.copyWith(openTime: openTime, closeTime: closeTime);
    return StoreHours(
      mon: apply(mon),
      tue: apply(tue),
      wed: apply(wed),
      thu: apply(thu),
      fri: apply(fri),
      sat: apply(sat),
      sun: apply(sun),
    );
  }

  factory StoreHours.fromJson(Map<String, dynamic> json) {
    StoreDayHours parse(String key) {
      final raw = json[key];
      if (raw is Map<String, dynamic>) {
        return StoreDayHours.fromJson(raw);
      }
      return const StoreDayHours(
        open: true,
        openTime: '07:00',
        closeTime: '22:00',
      );
    }

    return StoreHours(
      mon: parse('mon'),
      tue: parse('tue'),
      wed: parse('wed'),
      thu: parse('thu'),
      fri: parse('fri'),
      sat: parse('sat'),
      sun: parse('sun'),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'mon': mon.toJson(),
      'tue': tue.toJson(),
      'wed': wed.toJson(),
      'thu': thu.toJson(),
      'fri': fri.toJson(),
      'sat': sat.toJson(),
      'sun': sun.toJson(),
    };
  }
}

class OwnerStoreProfile {
  const OwnerStoreProfile({
    required this.id,
    required this.slug,
    required this.name,
    required this.vertical,
    required this.status,
    required this.isOpenNow,
    required this.addressLine,
    required this.city,
    required this.pincode,
    required this.supportsPickup,
    required this.supportsDelivery,
    required this.deliveryPincodes,
    required this.minOrderPaise,
    required this.deliveryFeePaise,
    required this.defaultLanguage,
    this.tagline,
    this.logoUrl,
    this.landmark,
    this.lat,
    this.lng,
    this.upiId,
    this.upiPayeeName,
    this.fssaiNumber,
    this.freeDeliveryAbovePaise,
    this.hours,
  });

  final String id;
  final String slug;
  final String name;
  final String vertical;
  final String status;
  final bool isOpenNow;
  final String addressLine;
  final String city;
  final String pincode;
  final bool supportsPickup;
  final bool supportsDelivery;
  final List<String> deliveryPincodes;
  final int minOrderPaise;
  final int deliveryFeePaise;
  final String defaultLanguage;
  final String? tagline;
  final String? logoUrl;
  final String? landmark;
  final double? lat;
  final double? lng;
  final String? upiId;
  final String? upiPayeeName;
  final String? fssaiNumber;
  final int? freeDeliveryAbovePaise;
  final StoreHours? hours;

  factory OwnerStoreProfile.fromJson(Map<String, dynamic> json) {
    final rawPincodes = json['deliveryPincodes'];
    final deliveryPincodes = rawPincodes is List
        ? rawPincodes.map((e) => e.toString()).toList()
        : const <String>[];
    final rawHours = json['hoursJson'];

    return OwnerStoreProfile(
      id: json['id'] as String,
      slug: json['slug'] as String,
      name: json['name'] as String,
      vertical: json['vertical'] as String? ?? 'GROCERY',
      status: json['status'] as String? ?? 'PENDING_VERIFICATION',
      isOpenNow: json['isOpenNow'] != false,
      addressLine: json['addressLine'] as String? ?? '',
      city: json['city'] as String? ?? '',
      pincode: json['pincode'] as String? ?? '',
      supportsPickup: json['supportsPickup'] != false,
      supportsDelivery: json['supportsDelivery'] != false,
      deliveryPincodes: deliveryPincodes,
      minOrderPaise: (json['minOrderPaise'] as num?)?.toInt() ?? 0,
      deliveryFeePaise: (json['deliveryFeePaise'] as num?)?.toInt() ?? 0,
      defaultLanguage: json['defaultLanguage'] as String? ?? 'en',
      tagline: json['tagline'] as String?,
      logoUrl: json['logoUrl'] as String?,
      landmark: json['landmark'] as String?,
      lat: (json['lat'] as num?)?.toDouble(),
      lng: (json['lng'] as num?)?.toDouble(),
      upiId: json['upiId'] as String?,
      upiPayeeName: json['upiPayeeName'] as String?,
      fssaiNumber: json['fssaiNumber'] as String?,
      freeDeliveryAbovePaise: (json['freeDeliveryAbovePaise'] as num?)?.toInt(),
      hours: rawHours is Map<String, dynamic>
          ? StoreHours.fromJson(rawHours)
          : null,
    );
  }

  OwnerStoreProfile copyWith({
    bool? isOpenNow,
    String? name,
    String? tagline,
    String? logoUrl,
  }) {
    return OwnerStoreProfile(
      id: id,
      slug: slug,
      name: name ?? this.name,
      vertical: vertical,
      status: status,
      isOpenNow: isOpenNow ?? this.isOpenNow,
      addressLine: addressLine,
      city: city,
      pincode: pincode,
      supportsPickup: supportsPickup,
      supportsDelivery: supportsDelivery,
      deliveryPincodes: deliveryPincodes,
      minOrderPaise: minOrderPaise,
      deliveryFeePaise: deliveryFeePaise,
      defaultLanguage: defaultLanguage,
      tagline: tagline ?? this.tagline,
      logoUrl: logoUrl ?? this.logoUrl,
      landmark: landmark,
      lat: lat,
      lng: lng,
      upiId: upiId,
      upiPayeeName: upiPayeeName,
      fssaiNumber: fssaiNumber,
      freeDeliveryAbovePaise: freeDeliveryAbovePaise,
      hours: hours,
    );
  }
}

class TodayStoreSummary {
  const TodayStoreSummary({
    required this.dateIst,
    required this.totalOrders,
    required this.acceptedOrders,
    required this.deliveredOrders,
    required this.grossSalesPaise,
    required this.pendingPaymentCount,
  });

  final String dateIst;
  final int totalOrders;
  final int acceptedOrders;
  final int deliveredOrders;
  final int grossSalesPaise;
  final int pendingPaymentCount;

  factory TodayStoreSummary.fromJson(Map<String, dynamic> json) {
    final rawAccepted = (json['acceptedOrders'] as num?)?.toInt() ?? 0;
    final rawReady = (json['readyOrders'] as num?)?.toInt() ?? 0;
    final rawOutForDelivery =
        (json['outForDeliveryOrders'] as num?)?.toInt() ?? 0;
    final pendingPayments =
        (json['pendingPaymentsCount'] as num?)?.toInt() ??
            (json['pendingPaymentCount'] as num?)?.toInt() ??
            0;
    return TodayStoreSummary(
      dateIst: json['dateIst'] as String? ?? '',
      totalOrders: (json['totalOrders'] as num?)?.toInt() ?? 0,
      acceptedOrders: rawAccepted + rawReady + rawOutForDelivery,
      deliveredOrders: (json['deliveredOrders'] as num?)?.toInt() ?? 0,
      grossSalesPaise: (json['grossSalesPaise'] as num?)?.toInt() ?? 0,
      pendingPaymentCount: pendingPayments,
    );
  }
}

class OwnerStoreOverview {
  const OwnerStoreOverview({
    required this.store,
    required this.featureFlags,
    required this.todaySummary,
  });

  final OwnerStoreProfile store;
  final OwnerFeatureFlags featureFlags;
  final TodayStoreSummary todaySummary;

  factory OwnerStoreOverview.fromJson(Map<String, dynamic> json) {
    return OwnerStoreOverview(
      store: OwnerStoreProfile.fromJson(json['store'] as Map<String, dynamic>),
      featureFlags: OwnerFeatureFlags.fromJson(
        (json['featureFlags'] as Map<String, dynamic>?) ?? const {},
      ),
      todaySummary: TodayStoreSummary.fromJson(
        (json['todaySummary'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }

  OwnerStoreOverview copyWith({
    OwnerStoreProfile? store,
    OwnerFeatureFlags? featureFlags,
    TodayStoreSummary? todaySummary,
  }) {
    return OwnerStoreOverview(
      store: store ?? this.store,
      featureFlags: featureFlags ?? this.featureFlags,
      todaySummary: todaySummary ?? this.todaySummary,
    );
  }
}

class CreateStoreRequest {
  const CreateStoreRequest({
    required this.name,
    required this.addressLine,
    required this.city,
    required this.pincode,
    this.vertical = 'GROCERY',
    this.tagline,
    this.logoUrl,
    this.landmark,
    this.lat,
    this.lng,
    this.fssaiNumber,
    this.upiId,
    this.upiPayeeName,
    this.hoursJson = StoreHours.defaultHours,
    this.supportsPickup = true,
    this.supportsDelivery = true,
    this.deliveryPincodes = const [],
    this.minOrderPaise = 0,
    this.deliveryFeePaise = 0,
    this.freeDeliveryAbovePaise,
    this.defaultLanguage = 'en',
  });

  final String name;
  final String vertical;
  final String? tagline;
  final String? logoUrl;
  final String addressLine;
  final String? landmark;
  final String city;
  final String pincode;
  final double? lat;
  final double? lng;
  final String? fssaiNumber;
  final String? upiId;
  final String? upiPayeeName;
  final StoreHours hoursJson;
  final bool supportsPickup;
  final bool supportsDelivery;
  final List<String> deliveryPincodes;
  final int minOrderPaise;
  final int deliveryFeePaise;
  final int? freeDeliveryAbovePaise;
  final String defaultLanguage;

  Map<String, dynamic> toJson() {
    return {
      'name': name.trim(),
      'vertical': vertical,
      if (tagline != null && tagline!.trim().isNotEmpty)
        'tagline': tagline!.trim(),
      if (logoUrl != null && logoUrl!.trim().isNotEmpty)
        'logoUrl': logoUrl!.trim(),
      'addressLine': addressLine.trim(),
      if (landmark != null && landmark!.trim().isNotEmpty)
        'landmark': landmark!.trim(),
      'city': city.trim(),
      'pincode': pincode.trim(),
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (fssaiNumber != null && fssaiNumber!.trim().isNotEmpty)
        'fssaiNumber': fssaiNumber!.trim(),
      if (upiId != null && upiId!.trim().isNotEmpty) 'upiId': upiId!.trim(),
      if (upiPayeeName != null && upiPayeeName!.trim().isNotEmpty)
        'upiPayeeName': upiPayeeName!.trim(),
      'hoursJson': hoursJson.toJson(),
      'supportsPickup': supportsPickup,
      'supportsDelivery': supportsDelivery,
      'deliveryPincodes': deliveryPincodes,
      'minOrderPaise': minOrderPaise,
      'deliveryFeePaise': deliveryFeePaise,
      if (freeDeliveryAbovePaise != null)
        'freeDeliveryAbovePaise': freeDeliveryAbovePaise,
      'defaultLanguage': defaultLanguage,
    };
  }
}

class CreateStoreResult {
  const CreateStoreResult({
    required this.store,
    required this.accessToken,
  });

  final OwnerStoreProfile store;
  final String accessToken;

  factory CreateStoreResult.fromJson(Map<String, dynamic> json) {
    return CreateStoreResult(
      store: OwnerStoreProfile.fromJson(json['store'] as Map<String, dynamic>),
      accessToken: json['accessToken'] as String,
    );
  }
}

class MasterCatalogCategory {
  const MasterCatalogCategory({
    required this.id,
    required this.slug,
    required this.nameEn,
    this.nameKn,
  });

  final String id;
  final String slug;
  final String nameEn;
  final String? nameKn;

  factory MasterCatalogCategory.fromJson(Map<String, dynamic> json) {
    return MasterCatalogCategory(
      id: json['id'] as String,
      slug: json['slug'] as String? ?? '',
      nameEn: json['nameEn'] as String? ?? '',
      nameKn: json['nameKn'] as String?,
    );
  }
}

class MasterCatalogItem {
  const MasterCatalogItem({
    required this.id,
    required this.categoryId,
    required this.nameEn,
    required this.mrpPaise,
    required this.unitType,
    required this.packSizeLabel,
    this.nameKn,
    this.brand,
    this.imageUrl,
    this.category,
    this.alreadyAdded = false,
  });

  final String id;
  final String categoryId;
  final String nameEn;
  final String? nameKn;
  final String? brand;
  final String packSizeLabel;
  final int mrpPaise;
  final String unitType;
  final String? imageUrl;
  final MasterCatalogCategory? category;
  final bool alreadyAdded;

  factory MasterCatalogItem.fromJson(Map<String, dynamic> json) {
    final rawCategory = json['category'];
    return MasterCatalogItem(
      id: json['id'] as String,
      categoryId: json['categoryId'] as String? ?? '',
      nameEn: json['nameEn'] as String? ?? '',
      nameKn: json['nameKn'] as String?,
      brand: json['brand'] as String?,
      packSizeLabel: json['packSizeLabel'] as String? ?? '',
      mrpPaise: (json['mrpPaise'] as num?)?.toInt() ?? 0,
      unitType: json['unitType'] as String? ?? 'PACKED',
      imageUrl: json['imageUrl'] as String?,
      category: rawCategory is Map<String, dynamic>
          ? MasterCatalogCategory.fromJson(rawCategory)
          : null,
      alreadyAdded: json['alreadyAdded'] == true,
    );
  }
}

class StoreProductDto {
  const StoreProductDto({
    required this.id,
    required this.storeId,
    required this.categoryId,
    required this.nameEn,
    required this.pricePaise,
    required this.mrpPaise,
    required this.unitType,
    required this.weightStepsGrams,
    required this.inStock,
    required this.isFeatured,
    required this.reviewStatus,
    required this.updatedAt,
    this.masterProductId,
    this.nameKn,
    this.brand,
    this.packSizeLabel,
    this.imageUrl,
    this.categoryNameEn,
    this.categoryNameKn,
    this.hasPendingMutation = false,
  });

  final String id;
  final String storeId;
  final String? masterProductId;
  final String categoryId;
  final String nameEn;
  final String? nameKn;
  final String? brand;
  final String? packSizeLabel;
  final String? imageUrl;
  final String? categoryNameEn;
  final String? categoryNameKn;
  final int pricePaise;
  final int mrpPaise;
  final String unitType;
  final List<int> weightStepsGrams;
  final bool inStock;
  final bool isFeatured;
  final String reviewStatus;
  final DateTime updatedAt;
  final bool hasPendingMutation;

  bool get isLoose => unitType == 'LOOSE_WEIGHT' || unitType == 'LOOSE_VOLUME';
  bool get isPendingReview => reviewStatus == 'PENDING_REVIEW';
  bool get priceExceedsMrp => mrpPaise > 0 && pricePaise > mrpPaise;

  StoreProductDto copyWith({
    int? pricePaise,
    int? mrpPaise,
    List<int>? weightStepsGrams,
    bool? inStock,
    DateTime? updatedAt,
    bool? hasPendingMutation,
  }) {
    return StoreProductDto(
      id: id,
      storeId: storeId,
      masterProductId: masterProductId,
      categoryId: categoryId,
      nameEn: nameEn,
      nameKn: nameKn,
      brand: brand,
      packSizeLabel: packSizeLabel,
      imageUrl: imageUrl,
      categoryNameEn: categoryNameEn,
      categoryNameKn: categoryNameKn,
      pricePaise: pricePaise ?? this.pricePaise,
      mrpPaise: mrpPaise ?? this.mrpPaise,
      unitType: unitType,
      weightStepsGrams: weightStepsGrams ?? this.weightStepsGrams,
      inStock: inStock ?? this.inStock,
      isFeatured: isFeatured,
      reviewStatus: reviewStatus,
      updatedAt: updatedAt ?? this.updatedAt,
      hasPendingMutation: hasPendingMutation ?? this.hasPendingMutation,
    );
  }

  factory StoreProductDto.fromJson(Map<String, dynamic> json) {
    final master = json['masterProduct'] as Map<String, dynamic>?;
    final category = json['category'] as Map<String, dynamic>?;
    final rawSteps = json['weightStepsGrams'];
    final steps = rawSteps is List
        ? rawSteps.map((e) => (e as num).toInt()).toList()
        : const <int>[];

    final nameEn = (json['customNameEn'] as String?) ??
        (master?['nameEn'] as String?) ??
        (json['nameEn'] as String?) ??
        'Item';
    final nameKn = (json['customNameKn'] as String?) ??
        (master?['nameKn'] as String?) ??
        (json['nameKn'] as String?);
    final imageUrl = (json['customImageUrl'] as String?) ??
        (master?['imageUrl'] as String?) ??
        (json['imageUrl'] as String?);

    return StoreProductDto(
      id: json['id'] as String,
      storeId: json['storeId'] as String? ?? '',
      masterProductId: json['masterProductId'] as String?,
      categoryId: json['categoryId'] as String? ?? '',
      nameEn: nameEn,
      nameKn: nameKn,
      brand: master?['brand'] as String?,
      packSizeLabel: master?['packSizeLabel'] as String?,
      imageUrl: imageUrl,
      categoryNameEn: category?['nameEn'] as String?,
      categoryNameKn: category?['nameKn'] as String?,
      pricePaise: (json['pricePaise'] as num?)?.toInt() ?? 0,
      mrpPaise: (json['mrpPaise'] as num?)?.toInt() ?? 0,
      unitType: json['unitType'] as String? ?? 'PACKED',
      weightStepsGrams: steps,
      inStock: json['inStock'] != false,
      isFeatured: json['isFeatured'] == true,
      reviewStatus: json['reviewStatus'] as String? ?? 'APPROVED',
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '')?.toUtc() ??
          DateTime.now().toUtc(),
    );
  }
}

class BulkAddCatalogResult {
  const BulkAddCatalogResult({
    required this.addedCount,
    required this.skippedCount,
    required this.items,
  });

  final int addedCount;
  final int skippedCount;
  final List<StoreProductDto> items;

  factory BulkAddCatalogResult.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final parsedItems = rawItems
        .whereType<Map<String, dynamic>>()
        .map(StoreProductDto.fromJson)
        .toList();
    return BulkAddCatalogResult(
      addedCount: (json['addedCount'] as num?)?.toInt() ?? parsedItems.length,
      skippedCount: (json['skippedCount'] as num?)?.toInt() ?? 0,
      items: parsedItems,
    );
  }
}

class CatalogDeltaPage {
  const CatalogDeltaPage({
    required this.items,
    required this.serverTime,
    this.nextCursor,
  });

  final List<StoreProductDto> items;
  final String? nextCursor;
  final DateTime serverTime;

  factory CatalogDeltaPage.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    return CatalogDeltaPage(
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(StoreProductDto.fromJson)
          .toList(),
      nextCursor: json['nextCursor'] as String?,
      serverTime: DateTime.tryParse(json['serverTime'] as String? ?? '')?.toUtc() ??
          DateTime.now().toUtc(),
    );
  }
}

class OwnerOrderItemDto {
  const OwnerOrderItemDto({
    required this.id,
    required this.storeProductId,
    required this.nameSnapshotEn,
    required this.quantity,
    required this.unitPricePaise,
    required this.lineTotalPaise,
    required this.status,
    this.nameSnapshotKn,
    this.weightGrams,
  });

  final String id;
  final String storeProductId;
  final String nameSnapshotEn;
  final String? nameSnapshotKn;
  final int quantity;
  final int? weightGrams;
  final int unitPricePaise;
  final int lineTotalPaise;
  final String status;

  bool get isRemoved => status == 'UNAVAILABLE_REMOVED';
  bool get isAdjusted => status == 'QUANTITY_ADJUSTED';

  factory OwnerOrderItemDto.fromJson(Map<String, dynamic> json) {
    return OwnerOrderItemDto(
      id: json['id'] as String? ?? '',
      storeProductId: json['storeProductId'] as String? ?? '',
      nameSnapshotEn: (json['nameSnapshotEn'] as String?) ??
          (json['nameEn'] as String?) ??
          'Item',
      nameSnapshotKn:
          (json['nameSnapshotKn'] as String?) ?? (json['nameKn'] as String?),
      quantity: (json['quantity'] as num?)?.toInt() ?? 0,
      weightGrams: (json['weightGrams'] as num?)?.toInt(),
      unitPricePaise: (json['unitPricePaise'] as num?)?.toInt() ?? 0,
      lineTotalPaise: (json['lineTotalPaise'] as num?)?.toInt() ?? 0,
      status: json['status'] as String? ?? 'ACTIVE',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'storeProductId': storeProductId,
      'nameSnapshotEn': nameSnapshotEn,
      if (nameSnapshotKn != null) 'nameSnapshotKn': nameSnapshotKn,
      'quantity': quantity,
      if (weightGrams != null) 'weightGrams': weightGrams,
      'unitPricePaise': unitPricePaise,
      'lineTotalPaise': lineTotalPaise,
      'status': status,
    };
  }
}

class OrderItemEditPatch {
  const OrderItemEditPatch({
    required this.orderItemId,
    required this.status,
    this.quantity,
  });

  final String orderItemId;
  final String status;
  final int? quantity;

  Map<String, dynamic> toJson() {
    return {
      'orderItemId': orderItemId,
      'status': status,
      if (quantity != null) 'quantity': quantity,
    };
  }
}

class DeliveryHelperLinkDto {
  const DeliveryHelperLinkDto({
    required this.token,
    required this.path,
    required this.expiresAt,
  });

  final String token;
  final String path;
  final DateTime expiresAt;

  String get fullUrl {
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    return 'https://paramkirana.in$normalizedPath';
  }

  factory DeliveryHelperLinkDto.fromJson(Map<String, dynamic> json) {
    return DeliveryHelperLinkDto(
      token: json['token'] as String? ?? '',
      path: json['path'] as String? ?? '',
      expiresAt: DateTime.tryParse(json['expiresAt'] as String? ?? '')?.toUtc() ??
          DateTime.now().toUtc().add(const Duration(hours: 24)),
    );
  }
}

class OrderItemsEditResult {
  const OrderItemsEditResult({
    required this.order,
    required this.items,
    required this.removedCount,
    required this.adjustedCount,
  });

  final OwnerOrderDto order;
  final List<OwnerOrderItemDto> items;
  final int removedCount;
  final int adjustedCount;

  factory OrderItemsEditResult.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final itemMaps = rawItems.whereType<Map<String, dynamic>>().toList();
    final typedItems = itemMaps.map(OwnerOrderItemDto.fromJson).toList();
    final orderHeader =
        OwnerOrderDto.fromJson(json['order'] as Map<String, dynamic>);
    final activeCount = typedItems.where((i) => !i.isRemoved).length;
    final removedList = json['removedItems'] as List<dynamic>? ?? const [];
    final adjustedList = json['adjustedItems'] as List<dynamic>? ?? const [];

    return OrderItemsEditResult(
      order: orderHeader.copyWith(
        items: itemMaps,
        itemCount: activeCount,
      ),
      items: typedItems,
      removedCount: removedList.length,
      adjustedCount: adjustedList.length,
    );
  }
}

class OrderStatusTransitionResult {
  const OrderStatusTransitionResult({
    required this.order,
    this.deliveryLink,
  });

  final OwnerOrderDto order;
  final DeliveryHelperLinkDto? deliveryLink;

  factory OrderStatusTransitionResult.fromJson(Map<String, dynamic> json) {
    final rawLink = json['deliveryLink'];
    return OrderStatusTransitionResult(
      order: OwnerOrderDto.fromJson(json['order'] as Map<String, dynamic>),
      deliveryLink: rawLink is Map<String, dynamic>
          ? DeliveryHelperLinkDto.fromJson(rawLink)
          : null,
    );
  }
}

class PaymentReceivedResult {
  const PaymentReceivedResult({
    required this.order,
    required this.alreadyConfirmed,
  });

  final OwnerOrderDto order;
  final bool alreadyConfirmed;

  factory PaymentReceivedResult.fromJson(Map<String, dynamic> json) {
    return PaymentReceivedResult(
      order: OwnerOrderDto.fromJson(json['order'] as Map<String, dynamic>),
      alreadyConfirmed: json['alreadyConfirmed'] == true,
    );
  }
}

class OwnerOrderDto {
  const OwnerOrderDto({
    required this.id,
    required this.storeId,
    required this.orderNumber,
    required this.status,
    required this.fulfillmentType,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.subtotalPaise,
    required this.deliveryFeePaise,
    required this.totalPaise,
    required this.itemCount,
    required this.placedAt,
    required this.items,
    this.customerName,
    this.customerPhoneMasked,
    this.pickupCode,
    this.estimatedReadyMinutes,
    this.customerNote,
    this.addressSnapshot,
    this.acceptedAt,
    this.completedAt,
    this.hasActiveDeliveryLink = false,
  });

  final String id;
  final String storeId;
  final String orderNumber;
  final String status;
  final String fulfillmentType;
  final String paymentMethod;
  final String paymentStatus;
  final int subtotalPaise;
  final int deliveryFeePaise;
  final int totalPaise;
  final int itemCount;
  final String? customerName;
  final String? customerPhoneMasked;
  final String? pickupCode;
  final int? estimatedReadyMinutes;
  final String? customerNote;
  final Map<String, dynamic>? addressSnapshot;
  final List<Map<String, dynamic>> items;
  final DateTime placedAt;
  final DateTime? acceptedAt;
  final DateTime? completedAt;
  final bool hasActiveDeliveryLink;

  List<OwnerOrderItemDto> get typedItems =>
      items.map(OwnerOrderItemDto.fromJson).toList();

  bool get isPickup => fulfillmentType == 'PICKUP';
  bool get isDelivery => fulfillmentType == 'DELIVERY';
  bool get isPaid => paymentStatus == 'RECEIVED';
  bool get isPlaced => status == 'PLACED';
  bool get isAccepted => status == 'ACCEPTED';
  bool get isReady => status == 'READY';
  bool get isOutForDelivery => status == 'OUT_FOR_DELIVERY';
  bool get isTerminal =>
      status == 'DELIVERED' ||
      status == 'REJECTED' ||
      status == 'DECLINED_TIMEOUT' ||
      status == 'CANCELLED';

  OwnerOrderDto copyWith({
    String? status,
    String? paymentMethod,
    String? paymentStatus,
    int? subtotalPaise,
    int? deliveryFeePaise,
    int? totalPaise,
    int? itemCount,
    String? customerName,
    String? customerPhoneMasked,
    String? pickupCode,
    int? estimatedReadyMinutes,
    String? customerNote,
    Map<String, dynamic>? addressSnapshot,
    List<Map<String, dynamic>>? items,
    DateTime? acceptedAt,
    DateTime? completedAt,
    bool? hasActiveDeliveryLink,
  }) {
    return OwnerOrderDto(
      id: id,
      storeId: storeId,
      orderNumber: orderNumber,
      status: status ?? this.status,
      fulfillmentType: fulfillmentType,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      paymentStatus: paymentStatus ?? this.paymentStatus,
      subtotalPaise: subtotalPaise ?? this.subtotalPaise,
      deliveryFeePaise: deliveryFeePaise ?? this.deliveryFeePaise,
      totalPaise: totalPaise ?? this.totalPaise,
      itemCount: itemCount ?? this.itemCount,
      customerName: customerName ?? this.customerName,
      customerPhoneMasked: customerPhoneMasked ?? this.customerPhoneMasked,
      pickupCode: pickupCode ?? this.pickupCode,
      estimatedReadyMinutes:
          estimatedReadyMinutes ?? this.estimatedReadyMinutes,
      customerNote: customerNote ?? this.customerNote,
      addressSnapshot: addressSnapshot ?? this.addressSnapshot,
      items: items ?? this.items,
      placedAt: placedAt,
      acceptedAt: acceptedAt ?? this.acceptedAt,
      completedAt: completedAt ?? this.completedAt,
      hasActiveDeliveryLink:
          hasActiveDeliveryLink ?? this.hasActiveDeliveryLink,
    );
  }

  /// Merges a header-only order response (e.g. from /accept, /reject, /status)
  /// without discarding cached items or customer details.
  OwnerOrderDto mergeWith(OwnerOrderDto updated) {
    final mergedItems = updated.items.isNotEmpty ? updated.items : items;
    final mergedItemCount = updated.items.isNotEmpty
        ? updated.items
            .where((item) => item['status'] != 'UNAVAILABLE_REMOVED')
            .length
        : (updated.itemCount > 0 ? updated.itemCount : itemCount);

    return OwnerOrderDto(
      id: updated.id,
      storeId: updated.storeId.isNotEmpty ? updated.storeId : storeId,
      orderNumber:
          updated.orderNumber.isNotEmpty ? updated.orderNumber : orderNumber,
      status: updated.status,
      fulfillmentType: updated.fulfillmentType,
      paymentMethod: updated.paymentMethod,
      paymentStatus: updated.paymentStatus,
      subtotalPaise: updated.subtotalPaise,
      deliveryFeePaise: updated.deliveryFeePaise,
      totalPaise: updated.totalPaise,
      itemCount: mergedItemCount,
      customerName: updated.customerName ?? customerName,
      customerPhoneMasked: updated.customerPhoneMasked ?? customerPhoneMasked,
      pickupCode: updated.pickupCode ?? pickupCode,
      estimatedReadyMinutes:
          updated.estimatedReadyMinutes ?? estimatedReadyMinutes,
      customerNote: updated.customerNote ?? customerNote,
      addressSnapshot: updated.addressSnapshot ?? addressSnapshot,
      items: mergedItems,
      placedAt: updated.placedAt,
      acceptedAt: updated.acceptedAt ?? acceptedAt,
      completedAt: updated.completedAt ?? completedAt,
      hasActiveDeliveryLink: updated.hasActiveDeliveryLink,
    );
  }

  factory OwnerOrderDto.fromJson(Map<String, dynamic> json) {
    final customer = json['customer'] as Map<String, dynamic>?;
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    final items = rawItems.whereType<Map<String, dynamic>>().toList();
    final rawAddress = json['addressSnapshotJson'];

    final computedActiveCount = items.isNotEmpty
        ? items.where((item) => item['status'] != 'UNAVAILABLE_REMOVED').length
        : 0;

    return OwnerOrderDto(
      id: json['id'] as String,
      storeId: json['storeId'] as String? ?? '',
      orderNumber: json['orderNumber'] as String? ?? '',
      status: json['status'] as String? ?? 'PLACED',
      fulfillmentType: json['fulfillmentType'] as String? ?? 'PICKUP',
      paymentMethod: json['paymentMethod'] as String? ?? 'CASH',
      paymentStatus: json['paymentStatus'] as String? ?? 'PENDING',
      subtotalPaise: (json['subtotalPaise'] as num?)?.toInt() ?? 0,
      deliveryFeePaise: (json['deliveryFeePaise'] as num?)?.toInt() ?? 0,
      totalPaise: (json['totalPaise'] as num?)?.toInt() ?? 0,
      itemCount: (json['itemCount'] as num?)?.toInt() ?? computedActiveCount,
      customerName: customer?['name'] as String?,
      customerPhoneMasked: customer?['phoneMasked'] as String?,
      pickupCode: json['pickupCode'] as String?,
      estimatedReadyMinutes: (json['estimatedReadyMinutes'] as num?)?.toInt(),
      customerNote: json['customerNote'] as String?,
      addressSnapshot:
          rawAddress is Map<String, dynamic> ? rawAddress : null,
      items: items,
      placedAt: DateTime.tryParse(json['placedAt'] as String? ?? '')?.toUtc() ??
          DateTime.now().toUtc(),
      acceptedAt: DateTime.tryParse(json['acceptedAt'] as String? ?? '')?.toUtc(),
      completedAt:
          DateTime.tryParse(json['completedAt'] as String? ?? '')?.toUtc(),
      hasActiveDeliveryLink: json['hasActiveDeliveryLink'] == true,
    );
  }
}

class CreateCustomItemRequest {
  const CreateCustomItemRequest({
    required this.nameEn,
    required this.categoryId,
    required this.pricePaise,
    this.nameKn,
    this.mrpPaise,
    this.unitType = 'PACKED',
    this.weightStepsGrams,
    this.imageUrl,
  });

  final String nameEn;
  final String? nameKn;
  final String categoryId;
  final int pricePaise;
  final int? mrpPaise;
  final String unitType;
  final List<int>? weightStepsGrams;
  final String? imageUrl;

  Map<String, dynamic> toJson() {
    return {
      'nameEn': nameEn.trim(),
      if (nameKn != null && nameKn!.trim().isNotEmpty) 'nameKn': nameKn!.trim(),
      'categoryId': categoryId,
      'pricePaise': pricePaise,
      if (mrpPaise != null && mrpPaise! > 0) 'mrpPaise': mrpPaise,
      'unitType': unitType,
      if (weightStepsGrams != null && weightStepsGrams!.isNotEmpty)
        'weightStepsGrams': weightStepsGrams,
      if (imageUrl != null && imageUrl!.trim().isNotEmpty)
        'imageUrl': imageUrl!.trim(),
    };
  }
}

class CreateCustomItemResult {
  const CreateCustomItemResult({
    required this.item,
    this.warnings = const [],
  });

  final StoreProductDto item;
  final List<String> warnings;

  factory CreateCustomItemResult.fromJson(Map<String, dynamic> json) {
    final rawWarnings = json['warnings'] as List<dynamic>? ?? const [];
    return CreateCustomItemResult(
      item: StoreProductDto.fromJson(json['item'] as Map<String, dynamic>),
      warnings: rawWarnings.map((w) => w.toString()).toList(),
    );
  }
}

class OwnerOrdersPage {
  const OwnerOrdersPage({
    required this.orders,
    this.nextCursor,
  });

  final List<OwnerOrderDto> orders;
  final String? nextCursor;

  factory OwnerOrdersPage.fromJson(Map<String, dynamic> json) {
    final rawOrders = json['orders'] as List<dynamic>? ?? const [];
    return OwnerOrdersPage(
      orders: rawOrders
          .whereType<Map<String, dynamic>>()
          .map(OwnerOrderDto.fromJson)
          .toList(),
      nextCursor: json['nextCursor'] as String?,
    );
  }
}

class AgentGatewayConfigDto {
  const AgentGatewayConfigDto({
    required this.enabled,
    this.readOnlyTools = const [],
    this.mutatingTools = const [],
  });

  final bool enabled;
  final List<String> readOnlyTools;
  final List<String> mutatingTools;

  factory AgentGatewayConfigDto.fromJson(Map<String, dynamic> json) {
    final rawRead = json['readOnlyTools'] as List<dynamic>? ?? const [];
    final rawMutating = json['mutatingTools'] as List<dynamic>? ?? const [];
    return AgentGatewayConfigDto(
      enabled: json['enabled'] == true,
      readOnlyTools: rawRead.map((e) => e.toString()).toList(),
      mutatingTools: rawMutating.map((e) => e.toString()).toList(),
    );
  }
}

class AgentExecuteResponseDto {
  const AgentExecuteResponseDto({
    required this.executed,
    required this.replayed,
    required this.agentActionId,
    required this.toolName,
    required this.auditLogId,
    required this.result,
  });

  final bool executed;
  final bool replayed;
  final String agentActionId;
  final String toolName;
  final String auditLogId;
  final Map<String, dynamic> result;

  factory AgentExecuteResponseDto.fromJson(Map<String, dynamic> json) {
    final rawResult = json['result'];
    return AgentExecuteResponseDto(
      executed: json['executed'] == true,
      replayed: json['replayed'] == true,
      agentActionId: json['agentActionId'] as String? ?? '',
      toolName: json['toolName'] as String? ?? '',
      auditLogId: json['auditLogId'] as String? ?? '',
      result: rawResult is Map<String, dynamic>
          ? rawResult
          : const <String, dynamic>{},
    );
  }
}
