import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/logging/safe_logger.dart';
import '../../core/models/owner_models.dart';
import '../../core/network/owner_api_client.dart';
import 'onboarding_services.dart';

class OnboardingState {
  const OnboardingState({
    this.currentStep = 0,
    this.shopName = '',
    this.tagline = '',
    this.selectedPhoto,
    this.addressLine = '',
    this.landmark = '',
    this.city = 'Bengaluru',
    this.pincode = '',
    this.gpsPin,
    this.openTime = '07:00',
    this.closeTime = '22:00',
    this.supportsPickup = true,
    this.supportsDelivery = true,
    this.deliveryPincodesCsv = '',
    this.minOrderRupees = 0,
    this.deliveryFeeRupees = 0,
    this.upiId = '',
    this.upiPayeeName = '',
    this.fssaiNumber = '',
    this.createdStore,
    this.masterCatalogItems = const [],
    this.selectedMasterProductIds = const {},
    this.selectedCategoryId,
    this.discountPercent = 0,
    this.isBusy = false,
    this.isLoadingCatalog = false,
    this.errorMessage,
  });

  static const int totalSteps = 5;

  final int currentStep;
  final String shopName;
  final String tagline;
  final ShopPhotoData? selectedPhoto;

  final String addressLine;
  final String landmark;
  final String city;
  final String pincode;
  final GpsPin? gpsPin;

  final String openTime;
  final String closeTime;
  final bool supportsPickup;
  final bool supportsDelivery;
  final String deliveryPincodesCsv;
  final int minOrderRupees;
  final int deliveryFeeRupees;

  final String upiId;
  final String upiPayeeName;
  final String fssaiNumber;

  final OwnerStoreProfile? createdStore;
  final List<MasterCatalogItem> masterCatalogItems;
  final Set<String> selectedMasterProductIds;
  final String? selectedCategoryId;
  final int discountPercent;

  final bool isBusy;
  final bool isLoadingCatalog;
  final String? errorMessage;

  String get slugPreview => slugifyStoreName(shopName);

  List<MasterCatalogCategory> get availableCategories {
    final seen = <String, MasterCatalogCategory>{};
    for (final item in masterCatalogItems) {
      final category = item.category;
      if (category != null) {
        seen.putIfAbsent(category.id, () => category);
      }
    }
    return seen.values.toList();
  }

  List<MasterCatalogItem> get filteredCatalogItems {
    if (selectedCategoryId == null || selectedCategoryId!.isEmpty) {
      return masterCatalogItems;
    }
    return masterCatalogItems
        .where((item) => item.categoryId == selectedCategoryId)
        .toList();
  }

  OnboardingState copyWith({
    int? currentStep,
    String? shopName,
    String? tagline,
    ShopPhotoData? selectedPhoto,
    String? addressLine,
    String? landmark,
    String? city,
    String? pincode,
    GpsPin? gpsPin,
    String? openTime,
    String? closeTime,
    bool? supportsPickup,
    bool? supportsDelivery,
    String? deliveryPincodesCsv,
    int? minOrderRupees,
    int? deliveryFeeRupees,
    String? upiId,
    String? upiPayeeName,
    String? fssaiNumber,
    OwnerStoreProfile? createdStore,
    List<MasterCatalogItem>? masterCatalogItems,
    Set<String>? selectedMasterProductIds,
    String? selectedCategoryId,
    bool clearCategoryFilter = false,
    int? discountPercent,
    bool? isBusy,
    bool? isLoadingCatalog,
    String? errorMessage,
    bool clearError = false,
  }) {
    return OnboardingState(
      currentStep: currentStep ?? this.currentStep,
      shopName: shopName ?? this.shopName,
      tagline: tagline ?? this.tagline,
      selectedPhoto: selectedPhoto ?? this.selectedPhoto,
      addressLine: addressLine ?? this.addressLine,
      landmark: landmark ?? this.landmark,
      city: city ?? this.city,
      pincode: pincode ?? this.pincode,
      gpsPin: gpsPin ?? this.gpsPin,
      openTime: openTime ?? this.openTime,
      closeTime: closeTime ?? this.closeTime,
      supportsPickup: supportsPickup ?? this.supportsPickup,
      supportsDelivery: supportsDelivery ?? this.supportsDelivery,
      deliveryPincodesCsv: deliveryPincodesCsv ?? this.deliveryPincodesCsv,
      minOrderRupees: minOrderRupees ?? this.minOrderRupees,
      deliveryFeeRupees: deliveryFeeRupees ?? this.deliveryFeeRupees,
      upiId: upiId ?? this.upiId,
      upiPayeeName: upiPayeeName ?? this.upiPayeeName,
      fssaiNumber: fssaiNumber ?? this.fssaiNumber,
      createdStore: createdStore ?? this.createdStore,
      masterCatalogItems: masterCatalogItems ?? this.masterCatalogItems,
      selectedMasterProductIds:
          selectedMasterProductIds ?? this.selectedMasterProductIds,
      selectedCategoryId: clearCategoryFilter
          ? null
          : (selectedCategoryId ?? this.selectedCategoryId),
      discountPercent: discountPercent ?? this.discountPercent,
      isBusy: isBusy ?? this.isBusy,
      isLoadingCatalog: isLoadingCatalog ?? this.isLoadingCatalog,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class OnboardingController extends StateNotifier<OnboardingState> {
  OnboardingController({
    required OwnerApiGateway api,
    required ShopPhotoPicker photoPicker,
    required LocationCaptureService locationService,
    SafeLogger? logger,
  })  : _api = api,
        _photoPicker = photoPicker,
        _locationService = locationService,
        _logger = logger ?? SafeLogger(),
        super(const OnboardingState());

  final OwnerApiGateway _api;
  final ShopPhotoPicker _photoPicker;
  final LocationCaptureService _locationService;
  final SafeLogger _logger;

  void updateShopName(String value) {
    state = state.copyWith(shopName: value, clearError: true);
  }

  void updateTagline(String value) {
    state = state.copyWith(tagline: value, clearError: true);
  }

  void updateAddressLine(String value) {
    state = state.copyWith(addressLine: value, clearError: true);
  }

  void updateLandmark(String value) {
    state = state.copyWith(landmark: value, clearError: true);
  }

  void updateCity(String value) {
    state = state.copyWith(city: value, clearError: true);
  }

  void updatePincode(String value) {
    state = state.copyWith(pincode: value, clearError: true);
  }

  void updateOpenTime(String hhmm) {
    state = state.copyWith(openTime: hhmm, clearError: true);
  }

  void updateCloseTime(String hhmm) {
    state = state.copyWith(closeTime: hhmm, clearError: true);
  }

  void updateSupportsPickup(bool value) {
    state = state.copyWith(supportsPickup: value, clearError: true);
  }

  void updateSupportsDelivery(bool value) {
    state = state.copyWith(supportsDelivery: value, clearError: true);
  }

  void updateDeliveryPincodesCsv(String value) {
    state = state.copyWith(deliveryPincodesCsv: value, clearError: true);
  }

  void updateMinOrderRupees(int value) {
    state = state.copyWith(
      minOrderRupees: value < 0 ? 0 : value,
      clearError: true,
    );
  }

  void updateDeliveryFeeRupees(int value) {
    state = state.copyWith(
      deliveryFeeRupees: value < 0 ? 0 : value,
      clearError: true,
    );
  }

  void updateUpiId(String value) {
    state = state.copyWith(upiId: value, clearError: true);
  }

  void updateUpiPayeeName(String value) {
    state = state.copyWith(upiPayeeName: value, clearError: true);
  }

  void updateFssaiNumber(String value) {
    state = state.copyWith(fssaiNumber: value, clearError: true);
  }

  Future<void> pickShopPhoto() async {
    try {
      final photo = await _photoPicker.pickShopPhoto();
      if (photo != null) {
        state = state.copyWith(selectedPhoto: photo, clearError: true);
      }
    } catch (error) {
      _logger.warn('Shop photo selection failed', {'err': error.toString()});
    }
  }

  Future<void> captureGpsPin() async {
    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final pin = await _locationService.captureCurrentLocation();
      state = state.copyWith(isBusy: false, gpsPin: pin);
    } catch (error) {
      _logger.warn('GPS capture failed', {'err': error.toString()});
      state = state.copyWith(isBusy: false);
    }
  }

  void goToPreviousStep() {
    if (state.currentStep <= 0) {
      return;
    }
    // Once the store is created on Step 4 -> Step 5, prevent re-submitting Step 4.
    if (state.currentStep == 4 && state.createdStore != null) {
      return;
    }
    state = state.copyWith(
      currentStep: state.currentStep - 1,
      clearError: true,
    );
  }

  void goToStep(int stepIndex) {
    final clamped = stepIndex.clamp(0, OnboardingState.totalSteps - 1);
    var nextState = state.copyWith(currentStep: clamped, clearError: true);
    if (clamped == 2 &&
        nextState.deliveryPincodesCsv.trim().isEmpty &&
        isValidIndianPincode(nextState.pincode)) {
      nextState = nextState.copyWith(
        deliveryPincodesCsv: nextState.pincode.trim(),
      );
    }
    if (clamped == 3 &&
        nextState.upiPayeeName.trim().isEmpty &&
        nextState.shopName.trim().isNotEmpty) {
      nextState = nextState.copyWith(upiPayeeName: nextState.shopName.trim());
    }
    state = nextState;
  }

  void setValidationError(String message) {
    state = state.copyWith(errorMessage: message);
  }

  /// Creates the store via `POST /api/v1/owner/stores`, uploads optional photo,
  /// fetches starter catalog via `GET /api/v1/owner/master-catalog`, and moves to Step 5.
  Future<bool> submitStoreAndLoadCatalog({
    required String defaultLanguage,
  }) async {
    state = state.copyWith(isBusy: true, clearError: true);

    try {
      final parsedDeliveryPincodes = state.supportsDelivery
          ? state.deliveryPincodesCsv
              .split(',')
              .map((s) => s.trim())
              .where(isValidIndianPincode)
              .toSet()
              .toList()
          : const <String>[];

      final effectiveDeliveryPincodes =
          parsedDeliveryPincodes.isNotEmpty || !state.supportsDelivery
              ? parsedDeliveryPincodes
              : [state.pincode.trim()];

      final hours = StoreHours.defaultHours.applyTimesToOpenDays(
        openTime: state.openTime,
        closeTime: state.closeTime,
      );

      final request = CreateStoreRequest(
        name: state.shopName.trim(),
        tagline: state.tagline.trim().isEmpty ? null : state.tagline.trim(),
        addressLine: state.addressLine.trim(),
        landmark: state.landmark.trim().isEmpty ? null : state.landmark.trim(),
        city: state.city.trim(),
        pincode: state.pincode.trim(),
        lat: state.gpsPin?.lat,
        lng: state.gpsPin?.lng,
        fssaiNumber:
            state.fssaiNumber.trim().isEmpty ? null : state.fssaiNumber.trim(),
        upiId: state.upiId.trim().isEmpty ? null : state.upiId.trim(),
        upiPayeeName: state.upiPayeeName.trim().isEmpty
            ? null
            : state.upiPayeeName.trim(),
        hoursJson: hours,
        supportsPickup: state.supportsPickup,
        supportsDelivery: state.supportsDelivery,
        deliveryPincodes: effectiveDeliveryPincodes,
        minOrderPaise: state.minOrderRupees * 100,
        deliveryFeePaise: state.deliveryFeeRupees * 100,
        defaultLanguage: defaultLanguage,
      );

      final createResult = await _api.createStore(request);
      var store = createResult.store;

      // Upload optional shop photo now that storeId is active on the JWT.
      final photo = state.selectedPhoto;
      if (photo != null && photo.bytes.isNotEmpty) {
        try {
          final logoUrl = await _api.uploadCatalogImage(
            bytes: photo.bytes,
            fileName: photo.fileName,
          );
          store = await _api.updateOwnerStore({'logoUrl': logoUrl});
        } catch (err) {
          _logger.warn('Optional shop photo upload skipped after error', {
            'storeId': store.id,
            'err': err.toString(),
          });
        }
      }

      state = state.copyWith(
        createdStore: store,
        currentStep: 4,
        isBusy: false,
        isLoadingCatalog: true,
      );

      await _loadStarterMasterCatalog();
      return true;
    } on OwnerApiException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.message);
      return false;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'Unable to create your shop right now. Please try again.',
      );
      return false;
    }
  }

  Future<void> _loadStarterMasterCatalog() async {
    try {
      final items = await _api.listMasterCatalog(limit: 50);
      final preselected = items.map((e) => e.id).toSet();
      state = state.copyWith(
        masterCatalogItems: items,
        selectedMasterProductIds: preselected,
        isLoadingCatalog: false,
      );
    } catch (err) {
      _logger.warn('Master catalog load failed during onboarding', {
        'err': err.toString(),
      });
      state = state.copyWith(isLoadingCatalog: false);
    }
  }

  void selectCategory(String? categoryId) {
    state = state.copyWith(
      selectedCategoryId: categoryId,
      clearCategoryFilter: categoryId == null,
    );
  }

  void setDiscountPercent(int percent) {
    state = state.copyWith(discountPercent: percent.clamp(0, 50));
  }

  void toggleProductSelection(String masterProductId) {
    final next = Set<String>.from(state.selectedMasterProductIds);
    if (next.contains(masterProductId)) {
      next.remove(masterProductId);
    } else {
      next.add(masterProductId);
    }
    state = state.copyWith(selectedMasterProductIds: next, clearError: true);
  }

  Future<OwnerStoreProfile?> publishShop({bool skipCatalog = false}) async {
    final store = state.createdStore;
    if (store == null) {
      return null;
    }

    state = state.copyWith(isBusy: true, clearError: true);
    try {
      if (!skipCatalog && state.selectedMasterProductIds.isNotEmpty) {
        await _api.bulkAddCatalog(
          masterProductIds: state.selectedMasterProductIds.toList(),
          defaultDiscountPercent: state.discountPercent,
        );
      }
      state = state.copyWith(isBusy: false);
      return store;
    } on OwnerApiException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.message);
      return null;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'Could not publish starter items. Please try again.',
      );
      return null;
    }
  }
}
