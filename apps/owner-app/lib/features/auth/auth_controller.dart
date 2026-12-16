import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/token_storage.dart';
import '../../core/db/owner_database.dart';
import '../../core/feature_flags.dart';
import '../../core/formatters/indian_formatters.dart';
import '../../core/logging/safe_logger.dart';
import '../../core/models/owner_models.dart';
import '../../core/network/owner_api_client.dart';
import '../../core/sync/offline_sync_engine.dart';

enum AuthStatus {
  loading,
  unauthenticated,
  needsOnboarding,
  authenticated,
}

class AuthState {
  const AuthState({
    this.status = AuthStatus.loading,
    this.session,
    this.storeOverview,
    this.localeCode = 'en',
    this.isBusy = false,
    this.errorMessage,
    this.otpSentToPhone,
    this.otpPhoneMasked,
    this.otpExpiresInSeconds = 300,
  });

  final AuthStatus status;
  final AuthSession? session;
  final OwnerStoreOverview? storeOverview;
  final String localeCode;
  final bool isBusy;
  final String? errorMessage;
  final String? otpSentToPhone;
  final String? otpPhoneMasked;
  final int otpExpiresInSeconds;

  OwnerFeatureFlags get effectiveFlags =>
      storeOverview?.featureFlags ??
      const OwnerFeatureFlags(aiAssistantEnabled: false);

  bool get isOtpStep => otpSentToPhone != null;

  AuthState copyWith({
    AuthStatus? status,
    AuthSession? session,
    bool clearSession = false,
    OwnerStoreOverview? storeOverview,
    bool clearStoreOverview = false,
    String? localeCode,
    bool? isBusy,
    String? errorMessage,
    bool clearError = false,
    String? otpSentToPhone,
    bool clearOtp = false,
    String? otpPhoneMasked,
    int? otpExpiresInSeconds,
  }) {
    return AuthState(
      status: status ?? this.status,
      session: clearSession ? null : (session ?? this.session),
      storeOverview: clearStoreOverview
          ? null
          : (storeOverview ?? this.storeOverview),
      localeCode: localeCode ?? this.localeCode,
      isBusy: isBusy ?? this.isBusy,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      otpSentToPhone:
          clearOtp ? null : (otpSentToPhone ?? this.otpSentToPhone),
      otpPhoneMasked:
          clearOtp ? null : (otpPhoneMasked ?? this.otpPhoneMasked),
      otpExpiresInSeconds: otpExpiresInSeconds ?? this.otpExpiresInSeconds,
    );
  }
}

class AuthController extends StateNotifier<AuthState> {
  AuthController({
    required OwnerApiGateway api,
    required TokenStorage tokenStorage,
    required OwnerDatabase database,
    required OfflineSyncEngine syncEngine,
    SafeLogger? logger,
    AuthState? initialState,
  })  : _api = api,
        _tokenStorage = tokenStorage,
        _db = database,
        _syncEngine = syncEngine,
        _logger = logger ?? SafeLogger(),
        super(initialState ?? const AuthState());

  final OwnerApiGateway _api;
  final TokenStorage _tokenStorage;
  final OwnerDatabase _db;
  final OfflineSyncEngine _syncEngine;
  final SafeLogger _logger;

  Future<void> bootstrap() async {
    final savedLocale = await _tokenStorage.readLocaleCode();
    final locale = (savedLocale == 'en' || savedLocale == 'kn')
        ? savedLocale!
        : 'en';

    final session = await _tokenStorage.readSession();
    if (session == null) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        localeCode: locale,
        clearSession: true,
        clearStoreOverview: true,
      );
      return;
    }

    final storeId = session.user.storeId;
    if (storeId == null || storeId.isEmpty) {
      state = state.copyWith(
        status: AuthStatus.needsOnboarding,
        session: session,
        localeCode: locale,
      );
      return;
    }

    state = state.copyWith(
      status: AuthStatus.authenticated,
      session: session,
      localeCode: locale,
    );

    _syncEngine.startAutoSync(storeId);
    await _loadStoreOverviewSilently(storeId);
  }

  Future<void> selectLocale(String localeCode) async {
    if (localeCode != 'en' && localeCode != 'kn') {
      return;
    }
    await _tokenStorage.saveLocaleCode(localeCode);
    state = state.copyWith(localeCode: localeCode);
  }

  Future<bool> requestOtp(String rawPhone) async {
    final normalized = normalizeIndianPhone(rawPhone);
    if (normalized == null) {
      return false;
    }

    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final expiresIn = await _api.requestOtp(phone: normalized);
      final masked = maskPhone(normalized);
      _logger.info('OTP requested for owner login', {'phone': normalized});
      state = state.copyWith(
        isBusy: false,
        otpSentToPhone: normalized,
        otpPhoneMasked: masked,
        otpExpiresInSeconds: expiresIn,
      );
      return true;
    } on OwnerApiException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.message);
      return false;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'Unable to send OTP right now. Please try again.',
      );
      return false;
    }
  }

  void resetToPhoneEntry() {
    state = state.copyWith(clearOtp: true, clearError: true);
  }

  Future<bool> verifyOtp({required String code}) async {
    final phone = state.otpSentToPhone;
    if (phone == null) {
      return false;
    }

    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final deviceId = await _tokenStorage.getOrCreateDeviceId();
      final session = await _api.verifyOtp(
        phone: phone,
        code: code.trim(),
        deviceId: deviceId,
        language: state.localeCode,
      );

      final storeId = session.user.storeId;
      if (storeId == null || storeId.isEmpty) {
        state = state.copyWith(
          status: AuthStatus.needsOnboarding,
          session: session,
          isBusy: false,
          clearOtp: true,
        );
        return true;
      }

      state = state.copyWith(
        status: AuthStatus.authenticated,
        session: session,
        isBusy: false,
        clearOtp: true,
      );
      _syncEngine.startAutoSync(storeId);
      unawaited(_loadStoreOverviewSilently(storeId));
      return true;
    } on OwnerApiException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.message);
      return false;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'OTP verification failed. Please check the code.',
      );
      return false;
    }
  }

  Future<void> completeOnboarding(OwnerStoreProfile store) async {
    final latestSession = await _tokenStorage.readSession();
    final updatedSession = latestSession ??
        state.session?.copyWith(
          user: state.session!.user.copyWith(
            role: 'OWNER',
            storeId: store.id,
          ),
        );

    state = state.copyWith(
      status: AuthStatus.authenticated,
      session: updatedSession,
      storeOverview: OwnerStoreOverview(
        store: store,
        featureFlags: const OwnerFeatureFlags(aiAssistantEnabled: false),
        todaySummary: TodayStoreSummary(
          dateIst: istDateYyyyMmDd(),
          totalOrders: 0,
          acceptedOrders: 0,
          deliveredOrders: 0,
          grossSalesPaise: 0,
          pendingPaymentCount: 0,
        ),
      ),
      clearError: true,
    );

    _syncEngine.startAutoSync(store.id);
    unawaited(_loadStoreOverviewSilently(store.id));
  }

  Future<bool> toggleStoreOpen() async {
    final overview = state.storeOverview;
    if (overview == null) {
      return false;
    }
    final nextOpen = !overview.store.isOpenNow;
    final err = await updateStoreProfile({'isOpenNow': nextOpen});
    return err == null;
  }

  /// Updates shop profile fields (`PATCH /api/v1/owner/store`).
  /// Returns `null` on success or an error message on failure.
  Future<String?> updateStoreProfile(Map<String, dynamic> patch) async {
    final overview = state.storeOverview;
    if (overview == null) {
      return 'Shop profile is not loaded yet.';
    }
    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final updatedStore = await _api.updateOwnerStore(patch);
      if (!mounted) return null;
      state = state.copyWith(
        isBusy: false,
        storeOverview: overview.copyWith(store: updatedStore),
      );
      return null;
    } on OwnerApiException catch (err) {
      if (!mounted) return err.message;
      state = state.copyWith(isBusy: false, errorMessage: err.message);
      return err.message;
    } catch (_) {
      const msg = 'Could not update shop settings. Please try again.';
      if (!mounted) return msg;
      state = state.copyWith(isBusy: false, errorMessage: msg);
      return msg;
    }
  }

  Future<void> refreshStoreOverview() async {
    final storeId = state.storeOverview?.store.id ?? state.session?.user.storeId;
    if (storeId == null || storeId.isEmpty) return;
    await _loadStoreOverviewSilently(storeId);
  }

  Future<void> logout() async {
    await _syncEngine.stopAutoSync();
    await _api.logout();
    await _db.clearAllLocalData();
    state = AuthState(
      status: AuthStatus.unauthenticated,
      localeCode: state.localeCode,
    );
  }

  Future<void> handleSessionExpired() async {
    await _syncEngine.stopAutoSync();
    await _tokenStorage.clearSession();
    state = AuthState(
      status: AuthStatus.unauthenticated,
      localeCode: state.localeCode,
    );
  }

  Future<void> _loadStoreOverviewSilently(String storeId) async {
    try {
      final overview = await _api.getOwnerStore();
      if (!mounted) return;
      state = state.copyWith(storeOverview: overview);
    } catch (err) {
      _logger.warn('Could not refresh store overview (using cached state)', {
        'storeId': storeId,
        'err': err.toString(),
      });
    }
    unawaited(_syncEngine.syncStore(storeId));
  }
}
