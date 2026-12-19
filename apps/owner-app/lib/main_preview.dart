import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'core/alerts/order_alarm_bridge.dart';
import 'core/alerts/order_alarm_models.dart';
import 'core/auth/token_storage.dart';
import 'core/feature_flags.dart';
import 'core/formatters/indian_formatters.dart';
import 'core/models/owner_models.dart';
import 'core/network/owner_api_client.dart';
import 'core/providers/app_providers.dart';
import 'core/sync/connectivity_monitor.dart';
import 'features/auth/sms_retriever_service.dart';
import 'features/onboarding/onboarding_services.dart';
import 'features/orders/order_share_service.dart';
import 'preview/in_memory_preview_database.dart';

/// Interactive Chrome / Desktop UI Preview entrypoint (`flutter run -d chrome -t lib/main_preview.dart`).
/// Uses realistic local sample data with zero backend dependency and zero impact on the Android APK.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const _ParamKiranaPreviewHost());
}

enum _PreviewMode { home, onboarding, login }

class _ParamKiranaPreviewHost extends StatefulWidget {
  const _ParamKiranaPreviewHost();

  @override
  State<_ParamKiranaPreviewHost> createState() =>
      _ParamKiranaPreviewHostState();
}

class _ParamKiranaPreviewHostState extends State<_ParamKiranaPreviewHost> {
  _PreviewMode _mode = _PreviewMode.home;
  bool _batteryWarningActive = true;
  bool _controlsExpanded = false;
  int _instanceCounter = 0;

  late _PreviewAlarmBridge _alarmBridge;
  late _PreviewApiGateway _api;
  late InMemoryPreviewOwnerDatabase _db;
  late ManualConnectivityMonitor _connectivity;
  late InMemoryTokenStorage _storage;

  @override
  void initState() {
    super.initState();
    _rebuildSession();
  }

  void _rebuildSession() {
    _alarmBridge = _PreviewAlarmBridge(
      batteryWarningActive: _batteryWarningActive,
    );
    _api = _PreviewApiGateway();
    _db = InMemoryPreviewOwnerDatabase();
    _connectivity = ManualConnectivityMonitor(initialOnline: true);

    final AuthSession? initialSession = switch (_mode) {
      _PreviewMode.home => const AuthSession(
          accessToken: 'preview-jwt',
          refreshToken: 'preview-refresh-token',
          deviceId: 'preview-chrome',
          user: AuthUser(
            id: 'owner-preview-1',
            role: 'OWNER',
            name: 'Ravi Kumar',
            phoneMasked: '98XXXX3210',
            storeId: 'store-ravi-1',
          ),
        ),
      _PreviewMode.onboarding => const AuthSession(
          accessToken: 'preview-jwt',
          refreshToken: 'preview-refresh-token',
          deviceId: 'preview-chrome',
          user: AuthUser(
            id: 'owner-preview-1',
            role: 'CUSTOMER',
            phoneMasked: '98XXXX3210',
            storeId: null,
          ),
        ),
      _PreviewMode.login => null,
    };

    _storage = InMemoryTokenStorage(initialSession: initialSession);
    _instanceCounter += 1;
  }

  void _switchMode(_PreviewMode nextMode) {
    setState(() {
      _mode = nextMode;
      _controlsExpanded = false;
      _rebuildSession();
    });
  }

  void _toggleBatteryWarning() {
    setState(() {
      _batteryWarningActive = !_batteryWarningActive;
      _rebuildSession();
    });
  }

  void _triggerIncomingOrderBell() {
    if (_mode != _PreviewMode.home) {
      _switchMode(_PreviewMode.home);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _alarmBridge.emitIncomingOrder(
          const OrderAlarmPayload(
            orderId: 'ord-new-1',
            orderNumber: 'PK-1042',
            totalPaise: 36800,
            storeId: 'store-ravi-1',
          ),
        );
      });
      return;
    }
    _alarmBridge.emitIncomingOrder(
      const OrderAlarmPayload(
        orderId: 'ord-new-1',
        orderNumber: 'PK-1042',
        totalPaise: 36800,
        storeId: 'store-ravi-1',
      ),
    );
  }

  String get _modeShortLabel => switch (_mode) {
        _PreviewMode.home => 'Home',
        _PreviewMode.onboarding => 'Wizard',
        _PreviewMode.login => 'Login',
      };

  Widget _buildPreviewApp() {
    return ProviderScope(
      key: ValueKey('preview_scope_$_instanceCounter'),
      overrides: [
        ownerApiProvider.overrideWithValue(_api),
        tokenStorageProvider.overrideWithValue(_storage),
        ownerDatabaseProvider.overrideWithValue(_db),
        connectivityMonitorProvider.overrideWithValue(_connectivity),
        orderAlarmBridgeProvider.overrideWithValue(_alarmBridge),
        orderShareServiceProvider.overrideWithValue(_PreviewShareService()),
        smsRetrieverProvider.overrideWithValue(_PreviewSmsRetriever()),
        shopPhotoPickerProvider.overrideWithValue(_PreviewPhotoPicker()),
        locationCaptureProvider.overrideWithValue(_PreviewLocationCapture()),
      ],
      child: const ParamKiranaOwnerApp(),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'ParamKirana Owner — UI Preview',
      theme: ThemeData.dark(useMaterial3: true),
      home: LayoutBuilder(
        builder: (context, constraints) {
          final isMobileViewport = constraints.maxWidth < 600;
          final appViewport = _buildPreviewApp();

          return Scaffold(
            backgroundColor: const Color(0xFF0F172A),
            body: Column(
              children: [
                // Compact collapsible preview bar (zero clutter on real phones)
                Material(
                  color: const Color(0xFF1E293B),
                  child: SafeArea(
                    bottom: false,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          SizedBox(
                            height: 36,
                            child: Row(
                              children: [
                                const Icon(
                                  Icons.science_outlined,
                                  size: 16,
                                  color: Color(0xFF2DD4BF),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  'Preview · $_modeShortLabel',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                                const Spacer(),
                                SizedBox(
                                  height: 30,
                                  child: FilledButton.icon(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: const Color(0xFFEA580C),
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                      ),
                                      textStyle: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                      ),
                                      visualDensity: VisualDensity.compact,
                                    ),
                                    onPressed: _triggerIncomingOrderBell,
                                    icon: const Icon(
                                      Icons.notifications_active,
                                      size: 14,
                                    ),
                                    label: const Text('Order Bell'),
                                  ),
                                ),
                                const SizedBox(width: 6),
                                SizedBox(
                                  height: 30,
                                  child: OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      side: const BorderSide(
                                        color: Color(0xFF475569),
                                      ),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                      ),
                                      textStyle: const TextStyle(fontSize: 12),
                                      visualDensity: VisualDensity.compact,
                                    ),
                                    onPressed: () => setState(
                                      () => _controlsExpanded =
                                          !_controlsExpanded,
                                    ),
                                    icon: Icon(
                                      _controlsExpanded
                                          ? Icons.expand_less
                                          : Icons.tune,
                                      size: 15,
                                    ),
                                    label: Text(
                                      _controlsExpanded ? 'Hide' : 'Modes',
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (_controlsExpanded)
                            Padding(
                              padding: const EdgeInsets.only(top: 6, bottom: 2),
                              child: SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                child: Row(
                                  children: [
                                    ChoiceChip(
                                      label: const Text('Home'),
                                      labelStyle: const TextStyle(fontSize: 12),
                                      visualDensity: VisualDensity.compact,
                                      materialTapTargetSize:
                                          MaterialTapTargetSize.shrinkWrap,
                                      selected: _mode == _PreviewMode.home,
                                      onSelected: (_) =>
                                          _switchMode(_PreviewMode.home),
                                    ),
                                    const SizedBox(width: 6),
                                    ChoiceChip(
                                      label: const Text('Setup Wizard'),
                                      labelStyle: const TextStyle(fontSize: 12),
                                      visualDensity: VisualDensity.compact,
                                      materialTapTargetSize:
                                          MaterialTapTargetSize.shrinkWrap,
                                      selected:
                                          _mode == _PreviewMode.onboarding,
                                      onSelected: (_) =>
                                          _switchMode(_PreviewMode.onboarding),
                                    ),
                                    const SizedBox(width: 6),
                                    ChoiceChip(
                                      label: const Text('Login / OTP'),
                                      labelStyle: const TextStyle(fontSize: 12),
                                      visualDensity: VisualDensity.compact,
                                      materialTapTargetSize:
                                          MaterialTapTargetSize.shrinkWrap,
                                      selected: _mode == _PreviewMode.login,
                                      onSelected: (_) =>
                                          _switchMode(_PreviewMode.login),
                                    ),
                                    const SizedBox(width: 6),
                                    FilterChip(
                                      label: const Text('Battery Banner'),
                                      labelStyle: const TextStyle(fontSize: 12),
                                      visualDensity: VisualDensity.compact,
                                      materialTapTargetSize:
                                          MaterialTapTargetSize.shrinkWrap,
                                      selected: _batteryWarningActive,
                                      onSelected: (_) =>
                                          _toggleBatteryWarning(),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
                // Full-screen on phones; realistic device bezel on desktop/Chrome
                Expanded(
                  child: isMobileViewport
                      ? appViewport
                      : Center(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Container(
                              width: 412,
                              constraints: const BoxConstraints(maxHeight: 840),
                              decoration: BoxDecoration(
                                color: Colors.black,
                                borderRadius: BorderRadius.circular(32),
                                border: Border.all(
                                  color: const Color(0xFF334155),
                                  width: 6,
                                ),
                                boxShadow: const [
                                  BoxShadow(
                                    color: Colors.black54,
                                    blurRadius: 32,
                                    offset: Offset(0, 14),
                                  ),
                                ],
                              ),
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(26),
                                child: appViewport,
                              ),
                            ),
                          ),
                        ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _PreviewShareService implements OrderShareService {
  @override
  Future<bool> shareText({required String text, String? subject}) async {
    await Clipboard.setData(ClipboardData(text: text));
    return false;
  }

  @override
  Future<bool> shareWhatsAppText({
    required String text,
    String? subject,
  }) async {
    await Clipboard.setData(ClipboardData(text: text));
    return false;
  }

  @override
  Future<bool> sharePngPoster({
    required Uint8List pngBytes,
    required String fileName,
    String? caption,
  }) async {
    return false;
  }

  @override
  Future<bool> dialPhoneNumber(String phoneNumber) async {
    await Clipboard.setData(ClipboardData(text: phoneNumber));
    return false;
  }
}

class _PreviewSmsRetriever implements SmsRetrieverService {
  @override
  Future<String?> listenForOtpCode({
    Duration timeout = const Duration(minutes: 5),
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    return '123456';
  }

  @override
  void cancel() {}
}

class _PreviewPhotoPicker implements ShopPhotoPicker {
  @override
  Future<ShopPhotoData?> pickShopPhoto() async {
    return const ShopPhotoData(bytes: [1, 2, 3, 4], fileName: 'ravi_shop.jpg');
  }
}

class _PreviewLocationCapture implements LocationCaptureService {
  @override
  Future<GpsPin?> captureCurrentLocation() async {
    return const GpsPin(lat: 12.9279, lng: 77.5838);
  }
}

class _PreviewAlarmBridge implements OrderAlarmBridge {
  _PreviewAlarmBridge({required bool batteryWarningActive})
      : _health = AlertHealthStatus(
          manufacturer: 'Xiaomi',
          oem: OemManufacturer.xiaomi,
          isIgnoringBatteryOptimizations: !batteryWarningActive,
          notificationsEnabled: true,
          canUseFullScreenIntent: true,
          androidApiLevel: 34,
        );

  final AlertHealthStatus _health;
  bool _ringing = false;
  OrderAlarmPayload? _active;

  final _incoming = StreamController<OrderAlarmPayload>.broadcast();
  final _cancelled = StreamController<OrderAlarmCancellation>.broadcast();
  final _tokens = StreamController<String>.broadcast();

  void emitIncomingOrder(OrderAlarmPayload payload) {
    _ringing = true;
    _active = payload;
    _incoming.add(payload);
  }

  @override
  Stream<OrderAlarmPayload> get incomingOrderAlerts => _incoming.stream;

  @override
  Stream<OrderAlarmCancellation> get alarmCancelledEvents => _cancelled.stream;

  @override
  Stream<String> get fcmTokenRefreshes => _tokens.stream;

  @override
  Future<bool> startAlarm(OrderAlarmPayload payload) async {
    emitIncomingOrder(payload);
    return true;
  }

  @override
  Future<bool> stopAlarm({String? orderId, String? reason}) async {
    _ringing = false;
    _active = null;
    _cancelled.add(OrderAlarmCancellation(orderId: orderId, reason: reason));
    return true;
  }

  @override
  Future<bool> isAlarmRinging() async => _ringing;

  @override
  Future<OrderAlarmPayload?> getActiveAlarmOrder() async => _active;

  @override
  Future<AlertHealthStatus> checkBatteryOptimization() async => _health;

  @override
  Future<bool> requestIgnoreBatteryOptimization() async => true;

  @override
  Future<bool> openOemAutostartSettings() async => true;

  @override
  Future<bool> openNotificationSettings() async => true;

  @override
  Future<bool> openBatterySettings() async => true;

  @override
  Future<DevicePushRegistrationInfo> getDevicePushRegistrationInfo() async =>
      const DevicePushRegistrationInfo(
        fcmToken: 'preview-fcm-token-123456',
        ramMb: 4096,
        androidApiLevel: 34,
        abi: 'arm64-v8a',
        manufacturer: 'Xiaomi',
      );

  @override
  void dispose() {
    unawaited(_incoming.close());
    unawaited(_cancelled.close());
    unawaited(_tokens.close());
  }
}

class _PreviewApiGateway implements OwnerApiGateway {
  _PreviewApiGateway() {
    _store = const OwnerStoreProfile(
      id: 'store-ravi-1',
      slug: 'ravi-kirana-stores',
      name: 'Ravi Kirana Stores',
      vertical: 'GROCERY',
      status: 'LIVE',
      isOpenNow: true,
      tagline: 'Fresh neighbourhood groceries in 20 mins',
      addressLine: '12, 4th Block, Jayanagar',
      landmark: 'Near Metro Station',
      city: 'Bengaluru',
      pincode: '560041',
      upiId: 'ravikirana@okaxis',
      upiPayeeName: 'Ravi Kirana Stores',
      fssaiNumber: '11223344556677',
      supportsPickup: true,
      supportsDelivery: true,
      deliveryPincodes: ['560041', '560011'],
      minOrderPaise: 10000,
      deliveryFeePaise: 2000,
      defaultLanguage: 'en',
      hours: StoreHours.defaultHours,
    );

    final now = DateTime.now().toUtc();
    _orders = {
      'ord-new-1': OwnerOrderDto(
        id: 'ord-new-1',
        storeId: _store.id,
        orderNumber: 'PK-1042',
        status: 'PLACED',
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'UPI_DIRECT',
        paymentStatus: 'PENDING',
        subtotalPaise: 34800,
        deliveryFeePaise: 2000,
        totalPaise: 36800,
        itemCount: 3,
        customerName: 'Ananya Rao',
        customerPhoneMasked: '98XXXX7712',
        customerNote: 'Please send fresh coriander if available.',
        addressSnapshot: const {
          'addressLine': '24, 9th Main, 4th Block Jayanagar',
          'landmark': 'Opposite Cosmopolitan Club',
          'pincode': '560041',
        },
        items: const [
          {
            'id': 'oi-101',
            'storeProductId': 'sp-atta',
            'nameSnapshotEn': 'Aashirvaad Shudh Chakki Atta 5 kg',
            'quantity': 1,
            'unitPricePaise': 26500,
            'lineTotalPaise': 26500,
            'status': 'ACTIVE',
          },
          {
            'id': 'oi-102',
            'storeProductId': 'sp-salt',
            'nameSnapshotEn': 'Tata Salt 1 kg',
            'quantity': 1,
            'unitPricePaise': 2800,
            'lineTotalPaise': 2800,
            'status': 'ACTIVE',
          },
          {
            'id': 'oi-103',
            'storeProductId': 'sp-milk',
            'nameSnapshotEn': 'Nandini GoodLife Milk 1 L',
            'quantity': 1,
            'unitPricePaise': 5500,
            'lineTotalPaise': 5500,
            'status': 'ACTIVE',
          },
        ],
        placedAt: now.subtract(const Duration(minutes: 2)),
      ),
      'ord-acc-1': OwnerOrderDto(
        id: 'ord-acc-1',
        storeId: _store.id,
        orderNumber: 'PK-1041',
        status: 'ACCEPTED',
        fulfillmentType: 'PICKUP',
        paymentMethod: 'UPI_DIRECT',
        paymentStatus: 'PENDING',
        subtotalPaise: 19800,
        deliveryFeePaise: 0,
        totalPaise: 19800,
        itemCount: 2,
        customerName: 'Suresh Gowda',
        customerPhoneMasked: '99XXXX4321',
        pickupCode: '4821',
        estimatedReadyMinutes: 15,
        items: const [
          {
            'id': 'oi-201',
            'storeProductId': 'sp-salt',
            'nameSnapshotEn': 'Tata Salt 1 kg',
            'quantity': 1,
            'unitPricePaise': 2800,
            'lineTotalPaise': 2800,
            'status': 'ACTIVE',
          },
          {
            'id': 'oi-202',
            'storeProductId': 'sp-dal',
            'nameSnapshotEn': 'Toor Dal (Loose)',
            'quantity': 2,
            'weightGrams': 500,
            'unitPricePaise': 8500,
            'lineTotalPaise': 17000,
            'status': 'ACTIVE',
          },
        ],
        placedAt: now.subtract(const Duration(minutes: 14)),
        acceptedAt: now.subtract(const Duration(minutes: 12)),
      ),
      'ord-ready-1': OwnerOrderDto(
        id: 'ord-ready-1',
        storeId: _store.id,
        orderNumber: 'PK-1040',
        status: 'READY',
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'CASH',
        paymentStatus: 'PENDING',
        subtotalPaise: 24500,
        deliveryFeePaise: 2000,
        totalPaise: 26500,
        itemCount: 2,
        customerName: 'Meenakshi Iyer',
        customerPhoneMasked: '97XXXX8890',
        estimatedReadyMinutes: 30,
        addressSnapshot: const {
          'addressLine': '108, 11th Cross, Jayanagar',
          'landmark': 'Near Ganesha Temple',
          'pincode': '560041',
        },
        items: const [
          {
            'id': 'oi-301',
            'storeProductId': 'sp-oil',
            'nameSnapshotEn': 'Fortune Sunlite Sunflower Oil 1 L',
            'quantity': 1,
            'unitPricePaise': 14500,
            'lineTotalPaise': 14500,
            'status': 'ACTIVE',
          },
          {
            'id': 'oi-302',
            'storeProductId': 'sp-coffee',
            'nameSnapshotEn': 'Bru Instant Coffee 100 g',
            'quantity': 1,
            'unitPricePaise': 10000,
            'lineTotalPaise': 10000,
            'status': 'ACTIVE',
          },
        ],
        placedAt: now.subtract(const Duration(minutes: 28)),
        acceptedAt: now.subtract(const Duration(minutes: 26)),
      ),
      'ord-done-1': OwnerOrderDto(
        id: 'ord-done-1',
        storeId: _store.id,
        orderNumber: 'PK-1039',
        status: 'DELIVERED',
        fulfillmentType: 'PICKUP',
        paymentMethod: 'UPI_DIRECT',
        paymentStatus: 'RECEIVED',
        subtotalPaise: 42000,
        deliveryFeePaise: 0,
        totalPaise: 42000,
        itemCount: 3,
        customerName: 'Karthik Hegde',
        customerPhoneMasked: '96XXXX1122',
        pickupCode: '7319',
        items: const [
          {
            'id': 'oi-401',
            'storeProductId': 'sp-atta',
            'nameSnapshotEn': 'Aashirvaad Shudh Chakki Atta 5 kg',
            'quantity': 1,
            'unitPricePaise': 26500,
            'lineTotalPaise': 26500,
            'status': 'ACTIVE',
          },
          {
            'id': 'oi-402',
            'storeProductId': 'sp-oil',
            'nameSnapshotEn': 'Fortune Sunlite Sunflower Oil 1 L',
            'quantity': 1,
            'unitPricePaise': 15500,
            'lineTotalPaise': 15500,
            'status': 'ACTIVE',
          },
        ],
        placedAt: now.subtract(const Duration(hours: 2)),
        acceptedAt: now.subtract(const Duration(hours: 1, minutes: 58)),
        completedAt: now.subtract(const Duration(hours: 1, minutes: 35)),
      ),
    };

    _products = {
      'sp-salt': StoreProductDto(
        id: 'sp-salt',
        storeId: _store.id,
        masterProductId: 'mp-salt',
        categoryId: 'cat-staples',
        categoryNameEn: 'Atta, Rice & Dal',
        nameEn: 'Tata Salt 1 kg',
        brand: 'Tata',
        packSizeLabel: '1 kg',
        pricePaise: 2800,
        mrpPaise: 3000,
        unitType: 'PACKED',
        weightStepsGrams: const [],
        inStock: true,
        isFeatured: true,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
      'sp-atta': StoreProductDto(
        id: 'sp-atta',
        storeId: _store.id,
        masterProductId: 'mp-atta',
        categoryId: 'cat-staples',
        categoryNameEn: 'Atta, Rice & Dal',
        nameEn: 'Aashirvaad Shudh Chakki Atta',
        brand: 'Aashirvaad',
        packSizeLabel: '5 kg',
        pricePaise: 26500,
        mrpPaise: 27500,
        unitType: 'PACKED',
        weightStepsGrams: const [],
        inStock: true,
        isFeatured: true,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
      'sp-dal': StoreProductDto(
        id: 'sp-dal',
        storeId: _store.id,
        masterProductId: 'mp-dal',
        categoryId: 'cat-staples',
        categoryNameEn: 'Atta, Rice & Dal',
        nameEn: 'Toor Dal (Loose)',
        packSizeLabel: 'Per kg',
        pricePaise: 17000,
        mrpPaise: 18500,
        unitType: 'LOOSE_WEIGHT',
        weightStepsGrams: const [250, 500, 1000, 2000],
        inStock: true,
        isFeatured: false,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
      'sp-milk': StoreProductDto(
        id: 'sp-milk',
        storeId: _store.id,
        masterProductId: 'mp-milk',
        categoryId: 'cat-dairy',
        categoryNameEn: 'Milk & Dairy',
        nameEn: 'Nandini GoodLife Milk',
        brand: 'Nandini',
        packSizeLabel: '1 L',
        pricePaise: 5500,
        mrpPaise: 5600,
        unitType: 'PACKED',
        weightStepsGrams: const [],
        inStock: true,
        isFeatured: true,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
      'sp-oil': StoreProductDto(
        id: 'sp-oil',
        storeId: _store.id,
        masterProductId: 'mp-oil',
        categoryId: 'cat-oils',
        categoryNameEn: 'Oils & Masala',
        nameEn: 'Fortune Sunlite Sunflower Oil',
        brand: 'Fortune',
        packSizeLabel: '1 L',
        pricePaise: 14500,
        mrpPaise: 15500,
        unitType: 'PACKED',
        weightStepsGrams: const [],
        inStock: true,
        isFeatured: false,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
      'sp-coffee': StoreProductDto(
        id: 'sp-coffee',
        storeId: _store.id,
        masterProductId: 'mp-coffee',
        categoryId: 'cat-beverages',
        categoryNameEn: 'Tea & Coffee',
        nameEn: 'Bru Instant Coffee',
        brand: 'Bru',
        packSizeLabel: '100 g',
        pricePaise: 10000,
        mrpPaise: 11000,
        unitType: 'PACKED',
        weightStepsGrams: const [],
        inStock: false,
        isFeatured: false,
        reviewStatus: 'APPROVED',
        updatedAt: now,
      ),
    };
  }

  late OwnerStoreProfile _store;
  late Map<String, OwnerOrderDto> _orders;
  late Map<String, StoreProductDto> _products;

  final List<MasterCatalogItem> _masterCatalog = const [
    MasterCatalogItem(
      id: 'mp-atta',
      categoryId: 'cat-staples',
      nameEn: 'Aashirvaad Shudh Chakki Atta',
      packSizeLabel: '5 kg',
      mrpPaise: 27500,
      unitType: 'PACKED',
      category: MasterCatalogCategory(
        id: 'cat-staples',
        slug: 'staples',
        nameEn: 'Atta, Rice & Dal',
      ),
    ),
    MasterCatalogItem(
      id: 'mp-salt',
      categoryId: 'cat-staples',
      nameEn: 'Tata Salt',
      packSizeLabel: '1 kg',
      mrpPaise: 3000,
      unitType: 'PACKED',
      category: MasterCatalogCategory(
        id: 'cat-staples',
        slug: 'staples',
        nameEn: 'Atta, Rice & Dal',
      ),
    ),
    MasterCatalogItem(
      id: 'mp-butter',
      categoryId: 'cat-dairy',
      nameEn: 'Amul Pasteurised Butter',
      packSizeLabel: '100 g',
      mrpPaise: 6000,
      unitType: 'PACKED',
      category: MasterCatalogCategory(
        id: 'cat-dairy',
        slug: 'dairy',
        nameEn: 'Milk & Dairy',
      ),
    ),
    MasterCatalogItem(
      id: 'mp-maggi',
      categoryId: 'cat-snacks',
      nameEn: 'Maggi 2-Minute Noodles (4-Pack)',
      packSizeLabel: '280 g',
      mrpPaise: 5600,
      unitType: 'PACKED',
      category: MasterCatalogCategory(
        id: 'cat-snacks',
        slug: 'snacks',
        nameEn: 'Snacks & Noodles',
      ),
    ),
    MasterCatalogItem(
      id: 'mp-surf',
      categoryId: 'cat-home',
      nameEn: 'Surf Excel Easy Wash Detergent',
      packSizeLabel: '1 kg',
      mrpPaise: 14500,
      unitType: 'PACKED',
      category: MasterCatalogCategory(
        id: 'cat-home',
        slug: 'home',
        nameEn: 'Home & Cleaning',
      ),
    ),
  ];

  @override
  Future<int> requestOtp({
    required String phone,
    String purpose = 'LOGIN',
    String roleHint = 'OWNER',
  }) async =>
      300;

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
    return AuthSession(
      accessToken: 'preview-jwt',
      refreshToken: 'preview-refresh-token',
      deviceId: deviceId,
      user: AuthUser(
        id: 'owner-preview-1',
        role: 'OWNER',
        phoneMasked: maskPhone(phone),
        storeId: _store.id,
      ),
    );
  }

  @override
  Future<void> logout() async {}

  @override
  Future<Map<String, dynamic>> exportPersonalData() async => {
        'exportedAtUtc': DateTime.now().toUtc().toIso8601String(),
        'user': {
          'id': 'owner-preview-1',
          'role': 'OWNER',
          'phoneMasked': '98XXXX3210',
        },
        'ownedStores': [
          {'id': _store.id, 'slug': _store.slug, 'name': _store.name},
        ],
      };

  @override
  Future<void> deleteAccount() async {}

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
    _store = OwnerStoreProfile(
      id: _store.id,
      slug: slugifyStoreName(request.name),
      name: request.name,
      vertical: request.vertical,
      status: 'LIVE',
      isOpenNow: true,
      tagline: request.tagline,
      addressLine: request.addressLine,
      landmark: request.landmark,
      city: request.city,
      pincode: request.pincode,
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
    return CreateStoreResult(store: _store, accessToken: 'preview-jwt');
  }

  @override
  Future<OwnerStoreOverview> getOwnerStore() async {
    return OwnerStoreOverview(
      store: _store,
      featureFlags: const OwnerFeatureFlags(aiAssistantEnabled: false),
      todaySummary: await getDailySummary(),
    );
  }

  @override
  Future<OwnerStoreProfile> updateOwnerStore(Map<String, dynamic> patch) async {
    _store = OwnerStoreProfile(
      id: _store.id,
      slug: _store.slug,
      name: (patch['name'] as String?) ?? _store.name,
      vertical: _store.vertical,
      status: _store.status,
      isOpenNow: (patch['isOpenNow'] as bool?) ?? _store.isOpenNow,
      tagline: patch.containsKey('tagline')
          ? patch['tagline'] as String?
          : _store.tagline,
      addressLine: (patch['addressLine'] as String?) ?? _store.addressLine,
      landmark: patch.containsKey('landmark')
          ? patch['landmark'] as String?
          : _store.landmark,
      city: (patch['city'] as String?) ?? _store.city,
      pincode: (patch['pincode'] as String?) ?? _store.pincode,
      upiId: patch.containsKey('upiId')
          ? patch['upiId'] as String?
          : _store.upiId,
      upiPayeeName: patch.containsKey('upiPayeeName')
          ? patch['upiPayeeName'] as String?
          : _store.upiPayeeName,
      fssaiNumber: patch.containsKey('fssaiNumber')
          ? patch['fssaiNumber'] as String?
          : _store.fssaiNumber,
      supportsPickup:
          (patch['supportsPickup'] as bool?) ?? _store.supportsPickup,
      supportsDelivery:
          (patch['supportsDelivery'] as bool?) ?? _store.supportsDelivery,
      deliveryPincodes: (patch['deliveryPincodes'] as List<dynamic>?)
              ?.map((e) => e.toString())
              .toList() ??
          _store.deliveryPincodes,
      minOrderPaise: (patch['minOrderPaise'] as int?) ?? _store.minOrderPaise,
      deliveryFeePaise:
          (patch['deliveryFeePaise'] as int?) ?? _store.deliveryFeePaise,
      defaultLanguage:
          (patch['defaultLanguage'] as String?) ?? _store.defaultLanguage,
      hours: patch['hoursJson'] is Map<String, dynamic>
          ? StoreHours.fromJson(patch['hoursJson'] as Map<String, dynamic>)
          : _store.hours,
    );
    return _store;
  }

  @override
  Future<String> uploadCatalogImage({
    required List<int> bytes,
    required String fileName,
  }) async =>
      '/uploads/preview/$fileName';

  @override
  Future<List<MasterCatalogItem>> listMasterCatalog({
    String? categoryId,
    String? query,
    String? cursor,
    int limit = 50,
  }) async {
    final q = query?.trim().toLowerCase() ?? '';
    return _masterCatalog.where((item) {
      if (q.isEmpty) return true;
      return item.nameEn.toLowerCase().contains(q);
    }).toList();
  }

  @override
  Future<BulkAddCatalogResult> bulkAddCatalog({
    required List<String> masterProductIds,
    int defaultDiscountPercent = 0,
  }) async {
    final created = <StoreProductDto>[];
    var skipped = 0;
    for (final masterId in masterProductIds) {
      final alreadyExists = _products.values.any(
        (p) => p.masterProductId == masterId,
      );
      if (alreadyExists) {
        skipped += 1;
        continue;
      }
      MasterCatalogItem? master;
      for (final candidate in _masterCatalog) {
        if (candidate.id == masterId) {
          master = candidate;
          break;
        }
      }
      if (master == null) continue;
      final suffix = (_products.length + 1).toString().padLeft(12, '0');
      final item = StoreProductDto(
        id: '22222222-2222-4222-8222-$suffix',
        storeId: _store.id,
        masterProductId: master.id,
        categoryId: master.categoryId,
        categoryNameEn: master.category?.nameEn,
        categoryNameKn: master.category?.nameKn,
        nameEn: master.nameEn,
        nameKn: master.nameKn,
        brand: master.brand,
        packSizeLabel: master.packSizeLabel,
        imageUrl: master.imageUrl,
        pricePaise: master.mrpPaise,
        mrpPaise: master.mrpPaise,
        unitType: master.unitType,
        weightStepsGrams: master.unitType == 'PACKED'
            ? const []
            : const [250, 500, 1000],
        inStock: true,
        isFeatured: false,
        reviewStatus: 'APPROVED',
        updatedAt: DateTime.now().toUtc(),
      );
      _products[item.id] = item;
      created.add(item);
    }
    return BulkAddCatalogResult(
      addedCount: created.length,
      skippedCount: skipped,
      items: created,
    );
  }

  @override
  Future<CatalogDeltaPage> listStoreItems({
    String? updatedSinceIso,
    String? cursor,
    int limit = 100,
  }) async {
    return CatalogDeltaPage(
      items: _products.values.toList(),
      serverTime: DateTime.now().toUtc(),
    );
  }

  @override
  Future<StoreProductDto> updateStoreItem({
    required String storeProductId,
    required Map<String, dynamic> patch,
  }) async {
    final existing = _products[storeProductId];
    if (existing == null) {
      throw const OwnerApiException(message: 'Item not found', statusCode: 404);
    }
    final updated = StoreProductDto(
      id: existing.id,
      storeId: existing.storeId,
      masterProductId: existing.masterProductId,
      categoryId: existing.categoryId,
      categoryNameEn: existing.categoryNameEn,
      nameEn: existing.nameEn,
      brand: existing.brand,
      packSizeLabel: existing.packSizeLabel,
      pricePaise: (patch['pricePaise'] as int?) ?? existing.pricePaise,
      mrpPaise: existing.mrpPaise,
      unitType: existing.unitType,
      weightStepsGrams: (patch['weightStepsGrams'] as List<dynamic>?)
              ?.map((e) => (e as num).toInt())
              .toList() ??
          existing.weightStepsGrams,
      inStock: (patch['inStock'] as bool?) ?? existing.inStock,
      isFeatured: existing.isFeatured,
      reviewStatus: existing.reviewStatus,
      updatedAt: DateTime.now().toUtc(),
    );
    _products[storeProductId] = updated;
    return updated;
  }

  @override
  Future<CreateCustomItemResult> createCustomItem(
    CreateCustomItemRequest request,
  ) async {
    final lower = request.nameEn.toLowerCase();
    const blocked = [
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
    if (blocked.any(lower.contains)) {
      throw const OwnerApiException(
        message:
            'Restricted item blocked: tobacco, alcohol, and medicines cannot be sold on ParamKirana.',
        statusCode: 422,
        code: 'RESTRICTED_ITEM_BLOCKED',
      );
    }
    final item = StoreProductDto(
      id: 'sp-custom-${DateTime.now().millisecondsSinceEpoch}',
      storeId: _store.id,
      categoryId: request.categoryId,
      categoryNameEn: 'Custom',
      nameEn: request.nameEn,
      pricePaise: request.pricePaise,
      mrpPaise: request.mrpPaise ?? request.pricePaise,
      unitType: request.unitType,
      weightStepsGrams: request.weightStepsGrams ?? const [],
      inStock: true,
      isFeatured: false,
      reviewStatus: 'PENDING_REVIEW',
      updatedAt: DateTime.now().toUtc(),
    );
    _products[item.id] = item;
    return CreateCustomItemResult(item: item);
  }

  @override
  Future<TodayStoreSummary> getDailySummary({String? dateIst}) async {
    final orders = _orders.values.toList();
    final accepted = orders
        .where(
          (o) =>
              o.status == 'ACCEPTED' ||
              o.status == 'READY' ||
              o.status == 'OUT_FOR_DELIVERY' ||
              o.status == 'DELIVERED',
        )
        .length;
    final delivered = orders.where((o) => o.status == 'DELIVERED').length;
    final sales = orders
        .where((o) => o.status != 'REJECTED' && o.status != 'CANCELLED')
        .fold<int>(0, (sum, o) => sum + o.totalPaise);
    final pendingPay = orders
        .where(
          (o) =>
              !o.isPaid &&
              o.status != 'REJECTED' &&
              o.status != 'CANCELLED' &&
              o.status != 'PLACED',
        )
        .length;
    return TodayStoreSummary(
      dateIst: dateIst ?? istDateYyyyMmDd(),
      totalOrders: orders.length,
      acceptedOrders: accepted,
      deliveredOrders: delivered,
      grossSalesPaise: sales,
      pendingPaymentCount: pendingPay,
    );
  }

  @override
  Future<OwnerOrdersPage> listOrders({
    String? status,
    String? dateIst,
    String? cursor,
    int limit = 50,
  }) async =>
      OwnerOrdersPage(orders: _orders.values.toList());

  @override
  Future<OwnerOrderDto> getOrderDetail(String orderId) async =>
      _orders[orderId]!;

  @override
  Future<OwnerOrderDto> acceptOrder({
    required String orderId,
    required int estimatedReadyMinutes,
  }) async {
    final updated = _orders[orderId]!.copyWith(
      status: 'ACCEPTED',
      estimatedReadyMinutes: estimatedReadyMinutes,
      acceptedAt: DateTime.now().toUtc(),
    );
    _orders[orderId] = updated;
    return updated;
  }

  @override
  Future<OwnerOrderDto> rejectOrder({
    required String orderId,
    required String reason,
  }) async {
    final updated = _orders[orderId]!.copyWith(
      status: 'REJECTED',
      completedAt: DateTime.now().toUtc(),
    );
    _orders[orderId] = updated;
    return updated;
  }

  @override
  Future<OrderItemsEditResult> editOrderItems({
    required String orderId,
    required List<OrderItemEditPatch> updates,
  }) async {
    final existing = _orders[orderId]!;
    final map = {for (final u in updates) u.orderItemId: u};
    final nextItems = existing.typedItems.map((item) {
      final patch = map[item.id];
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
      final q = patch.quantity ?? item.quantity;
      return OwnerOrderItemDto(
        id: item.id,
        storeProductId: item.storeProductId,
        nameSnapshotEn: item.nameSnapshotEn,
        quantity: q,
        weightGrams: item.weightGrams,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.unitPricePaise * q,
        status: patch.status,
      );
    }).toList();
    final subtotal = nextItems
        .where((i) => !i.isRemoved)
        .fold<int>(0, (s, i) => s + i.lineTotalPaise);
    final updated = existing.copyWith(
      subtotalPaise: subtotal,
      totalPaise: subtotal + existing.deliveryFeePaise,
      itemCount: nextItems.where((i) => !i.isRemoved).length,
      items: nextItems.map((i) => i.toJson()).toList(),
    );
    _orders[orderId] = updated;
    return OrderItemsEditResult(
      order: updated,
      items: nextItems,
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
    final updated = _orders[orderId]!.copyWith(
      status: toStatus,
      hasActiveDeliveryLink: toStatus == 'OUT_FOR_DELIVERY',
      completedAt:
          toStatus == 'DELIVERED' ? DateTime.now().toUtc() : null,
    );
    _orders[orderId] = updated;
    return OrderStatusTransitionResult(
      order: updated,
      deliveryLink: toStatus == 'OUT_FOR_DELIVERY'
          ? DeliveryHelperLinkDto(
              token: 'preview-delivery-token-2026',
              path: '/d/preview-delivery-token-2026',
              expiresAt: DateTime.now().toUtc().add(const Duration(hours: 24)),
            )
          : null,
    );
  }

  @override
  Future<PaymentReceivedResult> markPaymentReceived({
    required String orderId,
    String? method,
    int? amountPaise,
  }) async {
    final updated = _orders[orderId]!.copyWith(
      paymentStatus: 'RECEIVED',
      paymentMethod: method ?? _orders[orderId]!.paymentMethod,
    );
    _orders[orderId] = updated;
    return PaymentReceivedResult(order: updated, alreadyConfirmed: false);
  }

  @override
  Future<AgentGatewayConfigDto> getAgentConfig() async {
    return const AgentGatewayConfigDto(enabled: false);
  }

  @override
  Future<AgentExecuteResponseDto> executeAgentTool({
    required String toolName,
    required Map<String, Object?> arguments,
    required bool confirmedByOwner,
    required String agentActionId,
    bool highRiskOverride = false,
  }) async {
    throw const OwnerApiException(
      message: 'The AI assistant is currently disabled in MVP preview.',
      statusCode: 403,
      code: 'FEATURE_DISABLED',
    );
  }
}
