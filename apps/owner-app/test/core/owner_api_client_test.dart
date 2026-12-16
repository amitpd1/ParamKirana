import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/core/auth/token_storage.dart';
import 'package:paramkirana_owner/core/logging/safe_logger.dart';
import 'package:paramkirana_owner/core/models/owner_models.dart';
import 'package:paramkirana_owner/core/network/owner_api_client.dart';

typedef AdapterHandler = Future<ResponseBody> Function(RequestOptions options);

class _MockHttpAdapter implements HttpClientAdapter {
  _MockHttpAdapter(this.handler);

  final AdapterHandler handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(Map<String, dynamic> body, [int statusCode = 200]) {
  return ResponseBody.fromString(
    jsonEncode(body),
    statusCode,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );
}

void main() {
  group('OwnerApiClient JWT refresh & safe logging', () {
    test('single-flight refreshes expired JWT once for parallel 401 requests',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'expired-access-token',
          refreshToken: 'valid-refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      final loggedLines = <String>[];
      final logger = SafeLogger(
        sink: (line, {required level}) => loggedLines.add(line),
      );

      var refreshCalls = 0;
      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      final refreshDio = Dio(BaseOptions(baseUrl: 'https://api.test'));

      refreshDio.httpClientAdapter = _MockHttpAdapter((options) async {
        expect(options.path, '/api/v1/auth/refresh');
        refreshCalls += 1;
        await Future<void>.delayed(const Duration(milliseconds: 25));
        return _jsonResponse({
          'accessToken': 'fresh-access-token',
          'refreshToken': 'fresh-refresh-token-9876543210',
        });
      });

      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        final authHeader = options.headers['Authorization'] as String?;
        if (authHeader != 'Bearer fresh-access-token') {
          return _jsonResponse({'message': 'Unauthorized'}, 401);
        }
        return _jsonResponse({
          'items': const <dynamic>[],
          'nextCursor': null,
          'serverTime': '2026-12-13T06:00:00.000Z',
        });
      });

      final client = OwnerApiClient(
        tokenStorage: tokenStorage,
        logger: logger,
        dio: mainDio,
        refreshDio: refreshDio,
      );

      final results = await Future.wait([
        client.listStoreItems(),
        client.listStoreItems(),
      ]);

      expect(results, hasLength(2));
      expect(refreshCalls, 1);

      final updatedSession = await tokenStorage.readSession();
      expect(updatedSession?.accessToken, 'fresh-access-token');
      expect(updatedSession?.refreshToken, 'fresh-refresh-token-9876543210');

      // Verify no JWT tokens leaked into structured logs.
      final combinedLogs = loggedLines.join('\n');
      expect(combinedLogs, isNot(contains('expired-access-token')));
      expect(combinedLogs, isNot(contains('fresh-access-token')));
      expect(combinedLogs, isNot(contains('valid-refresh-token')));
    });

    test('clears session and invokes onSessionExpired when refresh fails',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'expired-access',
          refreshToken: 'revoked-refresh-token-123456',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      var expiredCallbackCount = 0;
      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      final refreshDio = Dio(BaseOptions(baseUrl: 'https://api.test'));

      refreshDio.httpClientAdapter = _MockHttpAdapter((options) async {
        return _jsonResponse({'message': 'Invalid refresh token'}, 401);
      });
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        return _jsonResponse({'message': 'Unauthorized'}, 401);
      });

      final client = OwnerApiClient(
        tokenStorage: tokenStorage,
        dio: mainDio,
        refreshDio: refreshDio,
        onSessionExpired: () => expiredCallbackCount += 1,
      );

      await expectLater(
        client.listStoreItems(),
        throwsA(
          isA<OwnerApiException>().having((e) => e.statusCode, 'status', 401),
        ),
      );

      expect(expiredCallbackCount, 1);
      expect(await tokenStorage.readSession(), isNull);
    });

    test('keeps session when refresh fails with a network error', () async {
      const initialSession = AuthSession(
        accessToken: 'expired-access',
        refreshToken: 'still-valid-refresh-token-1234',
        deviceId: 'device-abc',
        user: AuthUser(
          id: 'owner-1',
          role: 'OWNER',
          phoneMasked: '98XXXX3210',
          storeId: 'store-1',
        ),
      );
      final tokenStorage = InMemoryTokenStorage(initialSession: initialSession);

      var expiredCallbackCount = 0;
      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      final refreshDio = Dio(BaseOptions(baseUrl: 'https://api.test'));

      refreshDio.httpClientAdapter = _MockHttpAdapter((options) async {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
          error: 'Network is unreachable',
        );
      });
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        return _jsonResponse({'message': 'Unauthorized'}, 401);
      });

      final client = OwnerApiClient(
        tokenStorage: tokenStorage,
        dio: mainDio,
        refreshDio: refreshDio,
        onSessionExpired: () => expiredCallbackCount += 1,
      );

      await expectLater(
        client.listStoreItems(),
        throwsA(
          isA<OwnerApiException>()
              .having((e) => e.isNetworkError, 'isNetworkError', isTrue)
              .having((e) => e.isRetryable, 'isRetryable', isTrue),
        ),
      );

      expect(expiredCallbackCount, 0);
      final session = await tokenStorage.readSession();
      expect(session?.refreshToken, 'still-valid-refresh-token-1234');
      expect(session?.user.storeId, 'store-1');
    });

    test('keeps session when refresh endpoint returns 503', () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'expired-access',
          refreshToken: 'still-valid-refresh-token-5678',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      var expiredCallbackCount = 0;
      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      final refreshDio = Dio(BaseOptions(baseUrl: 'https://api.test'));

      refreshDio.httpClientAdapter = _MockHttpAdapter((options) async {
        return _jsonResponse({'message': 'Service unavailable'}, 503);
      });
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        return _jsonResponse({'message': 'Unauthorized'}, 401);
      });

      final client = OwnerApiClient(
        tokenStorage: tokenStorage,
        dio: mainDio,
        refreshDio: refreshDio,
        onSessionExpired: () => expiredCallbackCount += 1,
      );

      await expectLater(
        client.listStoreItems(),
        throwsA(
          isA<OwnerApiException>()
              .having((e) => e.statusCode, 'status', 503)
              .having((e) => e.isRetryable, 'isRetryable', isTrue),
        ),
      );

      expect(expiredCallbackCount, 0);
      expect(await tokenStorage.readSession(), isNotNull);
    });

    test('createStore persists upgraded OWNER JWT and storeId in TokenStorage',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'customer-token',
          refreshToken: 'refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'user-1',
            role: 'CUSTOMER',
            phoneMasked: '98XXXX3210',
          ),
        ),
      );

      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        expect(options.path, '/api/v1/owner/stores');
        expect(options.headers['Authorization'], 'Bearer customer-token');
        return _jsonResponse({
          'store': {
            'id': 'store-99',
            'slug': 'ravi-stores',
            'name': 'Ravi Stores',
            'vertical': 'GROCERY',
            'status': 'PENDING_VERIFICATION',
            'isOpenNow': true,
            'addressLine': '12 Main Road',
            'city': 'Bengaluru',
            'pincode': '560041',
            'supportsPickup': true,
            'supportsDelivery': true,
            'deliveryPincodes': ['560041'],
            'minOrderPaise': 0,
            'deliveryFeePaise': 0,
            'defaultLanguage': 'en',
          },
          'accessToken': 'upgraded-owner-jwt',
        });
      });

      final client = OwnerApiClient(tokenStorage: tokenStorage, dio: mainDio);
      final result = await client.createStore(
        const CreateStoreRequest(
          name: 'Ravi Stores',
          addressLine: '12 Main Road',
          city: 'Bengaluru',
          pincode: '560041',
        ),
      );

      expect(result.store.id, 'store-99');
      final session = await tokenStorage.readSession();
      expect(session?.accessToken, 'upgraded-owner-jwt');
      expect(session?.user.role, 'OWNER');
      expect(session?.user.storeId, 'store-99');
    });

    test('bulkAddCatalog parses server-generated StoreProduct UUIDs and counts',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'owner-jwt',
          refreshToken: 'refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        expect(options.path, '/api/v1/owner/catalog/bulk-add');
        return _jsonResponse({
          'addedCount': 1,
          'skippedCount': 1,
          'items': [
            {
              'id': 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
              'storeId': 'store-1',
              'masterProductId': 'mp-salt',
              'categoryId': 'cat-staples',
              'pricePaise': 2800,
              'mrpPaise': 3000,
              'unitType': 'PACKED',
              'weightStepsGrams': <int>[],
              'inStock': true,
              'isFeatured': false,
              'reviewStatus': 'APPROVED',
              'updatedAt': '2026-12-16T10:00:00.000Z',
              'masterProduct': {
                'nameEn': 'Tata Salt 1 kg',
                'brand': 'Tata',
                'packSizeLabel': '1 kg',
              },
              'category': {
                'nameEn': 'Staples',
              },
            },
          ],
          'warnings': const <Object>[],
        });
      });

      final client = OwnerApiClient(tokenStorage: tokenStorage, dio: mainDio);
      final res = await client.bulkAddCatalog(
        masterProductIds: const ['mp-salt', 'mp-existing'],
      );

      expect(res.addedCount, 1);
      expect(res.skippedCount, 1);
      expect(res.items, hasLength(1));
      expect(res.items.single.id, 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
      expect(res.items.single.nameEn, 'Tata Salt 1 kg');
    });

    test(
        'getDailySummary and getOwnerStore parse pendingPaymentsCount and align acceptedOrders',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'owner-jwt',
          refreshToken: 'refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        if (options.path == '/api/v1/owner/summary/daily') {
          return _jsonResponse({
            'dateIst': '2026-12-16',
            'totalOrders': 10,
            'placedOrders': 1,
            'acceptedOrders': 2,
            'readyOrders': 1,
            'outForDeliveryOrders': 2,
            'deliveredOrders': 4,
            'grossSalesPaise': 312000,
            'pendingPaymentsCount': 3,
          });
        }
        return _jsonResponse({
          'store': {
            'id': 'store-1',
            'slug': 'ravi-stores',
            'name': 'Ravi Stores',
          },
          'featureFlags': {'ai_assistant_enabled': false},
          'todaySummary': {
            'dateIst': '2026-12-16',
            'totalOrders': 10,
            'pendingOrders': 1,
            'acceptedOrders': 5,
            'deliveredOrders': 4,
            'grossSalesPaise': 312000,
            'pendingPaymentsCount': 3,
          },
        });
      });

      final client = OwnerApiClient(tokenStorage: tokenStorage, dio: mainDio);
      final daily = await client.getDailySummary();
      final overview = await client.getOwnerStore();

      expect(daily.pendingPaymentCount, 3);
      expect(daily.acceptedOrders, 5);
      expect(overview.todaySummary.pendingPaymentCount, 3);
      expect(overview.todaySummary.acceptedOrders, 5);
    });

    test('uploadCatalogImage prefers cardUrl and Zod 400 errors extract issues message',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'owner-jwt',
          refreshToken: 'refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        if (options.path == '/api/v1/owner/catalog/upload-image') {
          return _jsonResponse({
            'thumbUrl': '/uploads/thumb.webp',
            'cardUrl': '/uploads/card.webp',
          });
        }
        return _jsonResponse(
          {
            'code': 'VALIDATION_ERROR',
            'issues': [
              {'path': 'pincode', 'message': 'Enter a valid 6-digit Indian pincode'},
            ],
          },
          400,
        );
      });

      final client = OwnerApiClient(tokenStorage: tokenStorage, dio: mainDio);
      final url = await client.uploadCatalogImage(
        bytes: const [1, 2, 3],
        fileName: 'shop.jpg',
      );
      expect(url, '/uploads/card.webp');

      await expectLater(
        client.updateOwnerStore({'pincode': '000000'}),
        throwsA(
          isA<OwnerApiException>()
              .having((e) => e.code, 'code', 'VALIDATION_ERROR')
              .having(
                (e) => e.message,
                'message',
                'Enter a valid 6-digit Indian pincode',
              ),
        ),
      );
    });

    test('exportPersonalData and deleteAccount call DPDP /api/v1/me endpoints',
        () async {
      final tokenStorage = InMemoryTokenStorage(
        initialSession: const AuthSession(
          accessToken: 'owner-jwt',
          refreshToken: 'refresh-token-1234567890',
          deviceId: 'device-abc',
          user: AuthUser(
            id: 'owner-1',
            role: 'OWNER',
            phoneMasked: '98XXXX3210',
            storeId: 'store-1',
          ),
        ),
      );

      final seenRequests = <String>[];
      final mainDio = Dio(BaseOptions(baseUrl: 'https://api.test'));
      mainDio.httpClientAdapter = _MockHttpAdapter((options) async {
        seenRequests.add('${options.method} ${options.path}');
        if (options.method == 'GET' && options.path == '/api/v1/me/data-export') {
          return _jsonResponse({
            'exportedAtUtc': '2026-12-16T10:00:00.000Z',
            'user': {'id': 'owner-1', 'phoneMasked': '98XXXX3210'},
          });
        }
        return _jsonResponse({'deleted': true, 'anonymized': true});
      });

      final client = OwnerApiClient(tokenStorage: tokenStorage, dio: mainDio);
      final exported = await client.exportPersonalData();
      expect(exported['exportedAtUtc'], '2026-12-16T10:00:00.000Z');

      await client.deleteAccount();
      expect(
        seenRequests,
        equals([
          'GET /api/v1/me/data-export',
          'DELETE /api/v1/me/account',
        ]),
      );
    });
  });
}
