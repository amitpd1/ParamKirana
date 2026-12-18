import 'dart:async';

import 'package:dio/dio.dart';

import '../auth/token_storage.dart';
import '../logging/safe_logger.dart';
import '../models/owner_models.dart';

/// Structured error thrown by [OwnerApiClient] with HTTP status and server code.
class OwnerApiException implements Exception {
  const OwnerApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.isNetworkError = false,
  });

  final String message;
  final int? statusCode;
  final String? code;
  final bool isNetworkError;

  bool get isRetryable {
    if (isNetworkError) return true;
    final status = statusCode;
    if (status == null) return true;
    return status == 408 || status == 429 || status >= 500;
  }

  @override
  String toString() =>
      'OwnerApiException(status=$statusCode, code=$code, message=$message)';
}

/// Abstract gateway for all B-06 owner API calls (makes sync & UI cleanly testable).
abstract class OwnerApiGateway {
  Future<int> requestOtp({
    required String phone,
    String purpose = 'LOGIN',
    String roleHint = 'OWNER',
  });

  Future<AuthSession> verifyOtp({
    required String phone,
    required String code,
    required String deviceId,
    required String language,
    String consentVersion = '1.0',
    String platform = 'ANDROID',
    String? name,
  });

  Future<void> logout();

  Future<Map<String, dynamic>> exportPersonalData();

  Future<void> deleteAccount();

  Future<void> registerDeviceToken({
    required String deviceId,
    required String fcmToken,
    String platform = 'ANDROID',
    int? ramMb,
    int? androidApiLevel,
    String? abi,
    String? manufacturer,
  });

  Future<CreateStoreResult> createStore(CreateStoreRequest request);

  Future<OwnerStoreOverview> getOwnerStore();

  Future<OwnerStoreProfile> updateOwnerStore(Map<String, dynamic> patch);

  Future<String> uploadCatalogImage({
    required List<int> bytes,
    required String fileName,
  });

  Future<List<MasterCatalogItem>> listMasterCatalog({
    String? categoryId,
    String? query,
    String? cursor,
    int limit = 50,
  });

  Future<BulkAddCatalogResult> bulkAddCatalog({
    required List<String> masterProductIds,
    int defaultDiscountPercent = 0,
  });

  Future<CatalogDeltaPage> listStoreItems({
    String? updatedSinceIso,
    String? cursor,
    int limit = 100,
  });

  Future<StoreProductDto> updateStoreItem({
    required String storeProductId,
    required Map<String, dynamic> patch,
  });

  Future<CreateCustomItemResult> createCustomItem(
    CreateCustomItemRequest request,
  );

  Future<TodayStoreSummary> getDailySummary({String? dateIst});

  Future<OwnerOrdersPage> listOrders({
    String? status,
    String? dateIst,
    String? cursor,
    int limit = 50,
  });

  Future<OwnerOrderDto> getOrderDetail(String orderId);

  Future<OwnerOrderDto> acceptOrder({
    required String orderId,
    required int estimatedReadyMinutes,
  });

  Future<OwnerOrderDto> rejectOrder({
    required String orderId,
    required String reason,
  });

  Future<OrderItemsEditResult> editOrderItems({
    required String orderId,
    required List<OrderItemEditPatch> updates,
  });

  Future<OrderStatusTransitionResult> transitionOrderStatus({
    required String orderId,
    required String toStatus,
    String? reason,
  });

  Future<PaymentReceivedResult> markPaymentReceived({
    required String orderId,
    String? method,
    int? amountPaise,
  });

  Future<AgentGatewayConfigDto> getAgentConfig();

  Future<AgentExecuteResponseDto> executeAgentTool({
    required String toolName,
    required Map<String, Object?> arguments,
    required bool confirmedByOwner,
    required String agentActionId,
    bool highRiskOverride = false,
  });
}

/// Dio HTTP client with single-flight JWT refresh and Pino-safe logging.
class OwnerApiClient implements OwnerApiGateway {
  OwnerApiClient({
    required TokenStorage tokenStorage,
    SafeLogger? logger,
    String? baseUrl,
    Dio? dio,
    Dio? refreshDio,
    void Function()? onSessionExpired,
  })  : _tokenStorage = tokenStorage,
        _logger = logger ?? SafeLogger(),
        _onSessionExpired = onSessionExpired,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl ?? defaultBaseUrl,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 20),
                headers: const {
                  'Content-Type': 'application/json',
                  'Accept': 'application/json',
                },
              ),
            ) {
    _refreshDio = refreshDio ??
        Dio(
          BaseOptions(
            baseUrl: _dio.options.baseUrl,
            connectTimeout: _dio.options.connectTimeout,
            receiveTimeout: _dio.options.receiveTimeout,
            headers: const {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
          ),
        );

    _dio.interceptors.add(
      _JwtAuthInterceptor(
        dio: _dio,
        refreshDio: _refreshDio,
        tokenStorage: _tokenStorage,
        logger: _logger,
        onSessionExpired: _onSessionExpired,
      ),
    );
    _dio.interceptors.add(_SafeLoggingInterceptor(logger: _logger));
  }

  static const String defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3001',
  );

  final TokenStorage _tokenStorage;
  final SafeLogger _logger;
  final void Function()? _onSessionExpired;
  final Dio _dio;
  late final Dio _refreshDio;

  Dio get dio => _dio;

  @override
  Future<int> requestOtp({
    required String phone,
    String purpose = 'LOGIN',
    String roleHint = 'OWNER',
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/auth/otp/request',
        data: {
          'phone': phone,
          'purpose': purpose,
          'roleHint': roleHint,
        },
        options: Options(extra: const {'skipAuth': true}),
      );
      final data = response.data ?? const <String, dynamic>{};
      return (data['expiresInSeconds'] as num?)?.toInt() ?? 300;
    });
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
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/auth/otp/verify',
        data: {
          'phone': phone,
          'code': code,
          'deviceId': deviceId,
          'platform': platform,
          'consentVersion': consentVersion,
          'language': language,
          'isAge18Plus': true,
          if (name != null && name.trim().isNotEmpty) 'name': name.trim(),
        },
        options: Options(extra: const {'skipAuth': true}),
      );
      final data = response.data!;
      final session = AuthSession(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
        deviceId: deviceId,
        user: AuthUser.fromJson(data['user'] as Map<String, dynamic>),
      );
      await _tokenStorage.saveSession(session);
      return session;
    });
  }

  @override
  Future<void> logout() async {
    try {
      await _dio.post<Map<String, dynamic>>('/api/v1/auth/logout');
    } catch (error) {
      _logger.warn('Logout API call failed; clearing local session anyway', {
        'err': error.toString(),
      });
    } finally {
      await _tokenStorage.clearSession();
    }
  }

  @override
  Future<Map<String, dynamic>> exportPersonalData() async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/me/data-export',
      );
      return response.data ?? const <String, dynamic>{};
    });
  }

  @override
  Future<void> deleteAccount() async {
    await _guard(() async {
      await _dio.delete<Map<String, dynamic>>('/api/v1/me/account');
    });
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
    await _guard(() async {
      await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/device-token',
        data: {
          'deviceId': deviceId,
          'fcmToken': fcmToken,
          'platform': platform,
          if (ramMb != null) 'ramMb': ramMb,
          if (androidApiLevel != null) 'androidApiLevel': androidApiLevel,
          if (abi != null) 'abi': abi,
          if (manufacturer != null) 'manufacturer': manufacturer,
        },
      );
    });
  }

  @override
  Future<CreateStoreResult> createStore(CreateStoreRequest request) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/stores',
        data: request.toJson(),
      );
      final result = CreateStoreResult.fromJson(response.data!);

      // Store creation promotes role to OWNER and attaches storeId to the JWT.
      final existing = await _tokenStorage.readSession();
      if (existing != null) {
        await _tokenStorage.saveSession(
          existing.copyWith(
            accessToken: result.accessToken,
            user: existing.user.copyWith(
              role: 'OWNER',
              storeId: result.store.id,
            ),
          ),
        );
      }
      return result;
    });
  }

  @override
  Future<OwnerStoreOverview> getOwnerStore() async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/store',
      );
      return OwnerStoreOverview.fromJson(response.data!);
    });
  }

  @override
  Future<OwnerStoreProfile> updateOwnerStore(
    Map<String, dynamic> patch,
  ) async {
    return _guard(() async {
      final response = await _dio.patch<Map<String, dynamic>>(
        '/api/v1/owner/store',
        data: patch,
      );
      return OwnerStoreProfile.fromJson(
        response.data!['store'] as Map<String, dynamic>,
      );
    });
  }

  @override
  Future<String> uploadCatalogImage({
    required List<int> bytes,
    required String fileName,
  }) async {
    return _guard(() async {
      final formData = FormData.fromMap({
        'file': MultipartFile.fromBytes(bytes, filename: fileName),
      });
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/catalog/upload-image',
        data: formData,
        options: Options(contentType: 'multipart/form-data'),
      );
      final data = response.data ?? const <String, dynamic>{};
      final url = (data['cardUrl'] as String?) ??
          (data['mediumUrl'] as String?) ??
          (data['url'] as String?) ??
          (data['thumbUrl'] as String?);
      if (url == null || url.isEmpty) {
        throw const OwnerApiException(
          message: 'Server did not return an uploaded image URL.',
          code: 'INVALID_UPLOAD_RESPONSE',
        );
      }
      return url;
    });
  }

  @override
  Future<List<MasterCatalogItem>> listMasterCatalog({
    String? categoryId,
    String? query,
    String? cursor,
    int limit = 50,
  }) async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/master-catalog',
        queryParameters: {
          if (categoryId != null && categoryId.isNotEmpty)
            'categoryId': categoryId,
          if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
          if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
          'limit': limit,
        },
      );
      final rawItems = response.data?['items'] as List<dynamic>? ?? const [];
      return rawItems
          .whereType<Map<String, dynamic>>()
          .map(MasterCatalogItem.fromJson)
          .toList();
    });
  }

  @override
  Future<BulkAddCatalogResult> bulkAddCatalog({
    required List<String> masterProductIds,
    int defaultDiscountPercent = 0,
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/catalog/bulk-add',
        data: {
          'items': masterProductIds
              .map((id) => {'masterProductId': id})
              .toList(),
          'defaultDiscountPercent': defaultDiscountPercent,
        },
      );
      return BulkAddCatalogResult.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    });
  }

  @override
  Future<CatalogDeltaPage> listStoreItems({
    String? updatedSinceIso,
    String? cursor,
    int limit = 100,
  }) async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/catalog/items',
        queryParameters: {
          if (updatedSinceIso != null && updatedSinceIso.isNotEmpty)
            'updatedSince': updatedSinceIso,
          if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
          'limit': limit,
        },
      );
      return CatalogDeltaPage.fromJson(response.data!);
    });
  }

  @override
  Future<StoreProductDto> updateStoreItem({
    required String storeProductId,
    required Map<String, dynamic> patch,
  }) async {
    return _guard(() async {
      final response = await _dio.patch<Map<String, dynamic>>(
        '/api/v1/owner/catalog/items/$storeProductId',
        data: patch,
      );
      return StoreProductDto.fromJson(
        response.data!['item'] as Map<String, dynamic>,
      );
    });
  }

  @override
  Future<CreateCustomItemResult> createCustomItem(
    CreateCustomItemRequest request,
  ) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/catalog/custom-item',
        data: request.toJson(),
      );
      return CreateCustomItemResult.fromJson(response.data!);
    });
  }

  @override
  Future<TodayStoreSummary> getDailySummary({String? dateIst}) async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/summary/daily',
        queryParameters: {
          if (dateIst != null && dateIst.isNotEmpty) 'date': dateIst,
        },
      );
      return TodayStoreSummary.fromJson(response.data!);
    });
  }

  @override
  Future<OwnerOrdersPage> listOrders({
    String? status,
    String? dateIst,
    String? cursor,
    int limit = 50,
  }) async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/orders',
        queryParameters: {
          if (status != null && status.isNotEmpty) 'status': status,
          if (dateIst != null && dateIst.isNotEmpty) 'date': dateIst,
          if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
          'limit': limit,
        },
      );
      return OwnerOrdersPage.fromJson(response.data!);
    });
  }

  @override
  Future<OwnerOrderDto> getOrderDetail(String orderId) async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId',
      );
      return OwnerOrderDto.fromJson(
        response.data!['order'] as Map<String, dynamic>,
      );
    });
  }

  @override
  Future<OwnerOrderDto> acceptOrder({
    required String orderId,
    required int estimatedReadyMinutes,
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId/accept',
        data: {
          'estimatedReadyMinutes': estimatedReadyMinutes,
        },
      );
      return OwnerOrderDto.fromJson(
        response.data!['order'] as Map<String, dynamic>,
      );
    });
  }

  @override
  Future<OwnerOrderDto> rejectOrder({
    required String orderId,
    required String reason,
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId/reject',
        data: {
          'reason': reason,
        },
      );
      return OwnerOrderDto.fromJson(
        response.data!['order'] as Map<String, dynamic>,
      );
    });
  }

  @override
  Future<OrderItemsEditResult> editOrderItems({
    required String orderId,
    required List<OrderItemEditPatch> updates,
  }) async {
    return _guard(() async {
      final response = await _dio.patch<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId/items',
        data: {
          'updates': updates.map((u) => u.toJson()).toList(),
        },
      );
      return OrderItemsEditResult.fromJson(response.data!);
    });
  }

  @override
  Future<OrderStatusTransitionResult> transitionOrderStatus({
    required String orderId,
    required String toStatus,
    String? reason,
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId/status',
        data: {
          'toStatus': toStatus,
          if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
        },
      );
      return OrderStatusTransitionResult.fromJson(response.data!);
    });
  }

  @override
  Future<PaymentReceivedResult> markPaymentReceived({
    required String orderId,
    String? method,
    int? amountPaise,
  }) async {
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/orders/$orderId/payment-received',
        data: {
          if (method != null && method.isNotEmpty) 'method': method,
          if (amountPaise != null) 'amountPaise': amountPaise,
        },
      );
      return PaymentReceivedResult.fromJson(response.data!);
    });
  }

  @override
  Future<AgentGatewayConfigDto> getAgentConfig() async {
    return _guard(() async {
      final response = await _dio.get<Map<String, dynamic>>(
        '/api/v1/owner/agent/config',
      );
      return AgentGatewayConfigDto.fromJson(
        response.data ?? const <String, dynamic>{},
      );
    });
  }

  @override
  Future<AgentExecuteResponseDto> executeAgentTool({
    required String toolName,
    required Map<String, Object?> arguments,
    required bool confirmedByOwner,
    required String agentActionId,
    bool highRiskOverride = false,
  }) async {
    if (!confirmedByOwner) {
      throw ArgumentError.value(
        confirmedByOwner,
        'confirmedByOwner',
        'Mutating AI agent tools require explicit owner confirmation.',
      );
    }
    return _guard(() async {
      final response = await _dio.post<Map<String, dynamic>>(
        '/api/v1/owner/agent/execute',
        data: {
          'toolName': toolName,
          'arguments': arguments,
          'confirmedByOwner': true,
          'agentActionId': agentActionId,
          if (highRiskOverride) 'highRiskOverride': true,
        },
      );
      final data = response.data;
      if (data == null) {
        throw const OwnerApiException(
          message: 'Server returned an empty response for agent execution.',
          code: 'INVALID_AGENT_RESPONSE',
        );
      }
      return AgentExecuteResponseDto.fromJson(data);
    });
  }

  Future<T> _guard<T>(Future<T> Function() fn) async {
    try {
      return await fn();
    } on OwnerApiException {
      rethrow;
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  OwnerApiException _mapDioError(DioException err) {
    final isNetwork = err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout ||
        err.type == DioExceptionType.sendTimeout ||
        err.type == DioExceptionType.connectionError;

    final responseData = err.response?.data;
    String? code;
    String message = 'Unable to reach ParamKirana server. Please try again.';

    if (responseData is Map<String, dynamic>) {
      code = responseData['code'] as String?;
      final rawMessage = responseData['message'];
      final rawIssues = responseData['issues'];
      if (rawMessage is String && rawMessage.isNotEmpty) {
        message = rawMessage;
      } else if (rawMessage is List && rawMessage.isNotEmpty) {
        message = rawMessage.first.toString();
      } else if (rawIssues is List && rawIssues.isNotEmpty) {
        final firstIssue = rawIssues.first;
        if (firstIssue is Map<String, dynamic> &&
            firstIssue['message'] is String &&
            (firstIssue['message'] as String).isNotEmpty) {
          message = firstIssue['message'] as String;
        } else {
          message = firstIssue.toString();
        }
      }
    } else if (!isNetwork && err.message != null) {
      message = SafeLogger.sanitizeString(err.message!);
    }

    return OwnerApiException(
      message: message,
      statusCode: err.response?.statusCode,
      code: code,
      isNetworkError: isNetwork,
    );
  }
}

/// Result of a refresh attempt. Exactly one of these holds:
/// - [accessToken] is set: refresh succeeded.
/// - [transientError] is set: refresh could not complete (offline, timeout,
///   5xx); the session is kept so the owner is not logged out on flaky 4G.
/// - both are null: the server rejected the refresh token; session cleared.
class _RefreshOutcome {
  const _RefreshOutcome.success(String this.accessToken)
      : transientError = null;
  const _RefreshOutcome.expired()
      : accessToken = null,
        transientError = null;
  const _RefreshOutcome.transient(DioException this.transientError)
      : accessToken = null;

  final String? accessToken;
  final DioException? transientError;
}

/// Attaches Bearer JWT and performs single-flight refresh rotation on 401.
class _JwtAuthInterceptor extends Interceptor {
  _JwtAuthInterceptor({
    required this.dio,
    required this.refreshDio,
    required this.tokenStorage,
    required this.logger,
    this.onSessionExpired,
  });

  final Dio dio;
  final Dio refreshDio;
  final TokenStorage tokenStorage;
  final SafeLogger logger;
  final void Function()? onSessionExpired;

  Completer<_RefreshOutcome>? _refreshCompleter;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (options.extra['skipAuth'] == true) {
      handler.next(options);
      return;
    }

    final session = await tokenStorage.readSession();
    if (session != null && session.accessToken.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer ${session.accessToken}';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final statusCode = err.response?.statusCode;
    final options = err.requestOptions;
    final alreadyRetried = options.extra['authRetried'] == true;
    final skipAuth = options.extra['skipAuth'] == true;
    final isRefreshPath = options.path.contains('/api/v1/auth/refresh');

    if (statusCode != 401 || alreadyRetried || skipAuth || isRefreshPath) {
      handler.next(err);
      return;
    }

    final outcome = await _refreshAccessToken();
    final newAccessToken = outcome.accessToken;
    if (newAccessToken == null) {
      final transient = outcome.transientError;
      if (transient != null) {
        // Surface the refresh failure (network/5xx) instead of the 401 so the
        // caller treats it as retryable and keeps queued mutations pending.
        handler.next(
          DioException(
            requestOptions: options,
            response: transient.response,
            type: transient.type,
            error: transient.error,
            message: transient.message,
          ),
        );
        return;
      }
      handler.next(err);
      return;
    }

    try {
      final retryOptions = options.copyWith(
        headers: {
          ...options.headers,
          'Authorization': 'Bearer $newAccessToken',
        },
        extra: {
          ...options.extra,
          'authRetried': true,
        },
      );
      final retryResponse = await dio.fetch<dynamic>(retryOptions);
      handler.resolve(retryResponse);
    } on DioException catch (retryErr) {
      handler.next(retryErr);
    }
  }

  Future<_RefreshOutcome> _refreshAccessToken() async {
    final inFlight = _refreshCompleter;
    if (inFlight != null) {
      return inFlight.future;
    }

    final completer = Completer<_RefreshOutcome>();
    _refreshCompleter = completer;
    try {
      final outcome = await _performRefresh();
      completer.complete(outcome);
      return outcome;
    } finally {
      _refreshCompleter = null;
    }
  }

  /// Never throws. Clears the session only when the server definitively
  /// rejects the refresh token (400/401/403).
  Future<_RefreshOutcome> _performRefresh() async {
    try {
      final session = await tokenStorage.readSession();
      if (session == null || session.refreshToken.isEmpty) {
        return const _RefreshOutcome.expired();
      }

      logger.info('Refreshing expired access token');
      final response = await refreshDio.post<Map<String, dynamic>>(
        '/api/v1/auth/refresh',
        data: {
          'refreshToken': session.refreshToken,
          'deviceId': session.deviceId,
        },
      );

      final data = response.data;
      final nextAccess = data?['accessToken'] as String?;
      final nextRefresh = data?['refreshToken'] as String?;
      if (nextAccess == null || nextRefresh == null) {
        logger.warn('Refresh response missing tokens; clearing session');
        await _expireSession();
        return const _RefreshOutcome.expired();
      }

      await tokenStorage.saveSession(
        session.copyWith(
          accessToken: nextAccess,
          refreshToken: nextRefresh,
        ),
      );
      return _RefreshOutcome.success(nextAccess);
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (_isRefreshRejected(status)) {
        logger.warn('Refresh token rejected; clearing session', {
          'statusCode': status,
        });
        await _expireSession();
        return const _RefreshOutcome.expired();
      }
      logger.warn('Refresh failed transiently; keeping session', {
        'statusCode': status,
        'errorType': error.type.name,
      });
      return _RefreshOutcome.transient(error);
    } catch (error) {
      logger.warn('Refresh failed unexpectedly; keeping session', {
        'err': error.toString(),
      });
      return _RefreshOutcome.transient(
        DioException(
          requestOptions: RequestOptions(path: '/api/v1/auth/refresh'),
          error: error,
        ),
      );
    }
  }

  static bool _isRefreshRejected(int? status) {
    return status == 400 || status == 401 || status == 403;
  }

  Future<void> _expireSession() async {
    await tokenStorage.clearSession();
    onSessionExpired?.call();
  }
}

/// Logs HTTP activity using [SafeLogger] without ever emitting headers or bodies
/// that could contain tokens, OTPs, phone numbers, or addresses.
class _SafeLoggingInterceptor extends Interceptor {
  _SafeLoggingInterceptor({required this.logger});

  final SafeLogger logger;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    options.extra['startedAtMs'] = DateTime.now().millisecondsSinceEpoch;
    logger.debug('http_request', {
      'method': options.method,
      'path': options.path,
    });
    handler.next(options);
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    final startedAt = response.requestOptions.extra['startedAtMs'] as int?;
    final elapsedMs = startedAt != null
        ? DateTime.now().millisecondsSinceEpoch - startedAt
        : null;
    logger.info('http_response', {
      'method': response.requestOptions.method,
      'path': response.requestOptions.path,
      'statusCode': response.statusCode,
      if (elapsedMs != null) 'durationMs': elapsedMs,
    });
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final startedAt = err.requestOptions.extra['startedAtMs'] as int?;
    final elapsedMs = startedAt != null
        ? DateTime.now().millisecondsSinceEpoch - startedAt
        : null;
    logger.warn('http_error', {
      'method': err.requestOptions.method,
      'path': err.requestOptions.path,
      'statusCode': err.response?.statusCode,
      'errorType': err.type.name,
      if (elapsedMs != null) 'durationMs': elapsedMs,
    });
    handler.next(err);
  }
}
