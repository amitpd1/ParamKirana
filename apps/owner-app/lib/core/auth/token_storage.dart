import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';

import '../models/owner_models.dart';

/// Persists owner session credentials, device ID, and preferred locale.
abstract class TokenStorage {
  Future<AuthSession?> readSession();
  Future<void> saveSession(AuthSession session);
  Future<void> clearSession();
  Future<String> getOrCreateDeviceId();
  Future<String?> readLocaleCode();
  Future<void> saveLocaleCode(String localeCode);
}

class SecureTokenStorage implements TokenStorage {
  SecureTokenStorage({
    FlutterSecureStorage? storage,
    Uuid? uuid,
  })  : _storage = storage ?? const FlutterSecureStorage(),
        _uuid = uuid ?? const Uuid();

  final FlutterSecureStorage _storage;
  final Uuid _uuid;

  static const _kAccessToken = 'pk_access_token';
  static const _kRefreshToken = 'pk_refresh_token';
  static const _kDeviceId = 'pk_device_id';
  static const _kUserJson = 'pk_user_json';
  static const _kLocaleCode = 'pk_locale_code';

  @override
  Future<AuthSession?> readSession() async {
    final accessToken = await _storage.read(key: _kAccessToken);
    final refreshToken = await _storage.read(key: _kRefreshToken);
    final userRaw = await _storage.read(key: _kUserJson);
    if (accessToken == null ||
        accessToken.isEmpty ||
        refreshToken == null ||
        refreshToken.isEmpty ||
        userRaw == null ||
        userRaw.isEmpty) {
      return null;
    }

    try {
      final decoded = jsonDecode(userRaw);
      if (decoded is! Map<String, dynamic>) {
        return null;
      }
      final deviceId = await getOrCreateDeviceId();
      return AuthSession(
        accessToken: accessToken,
        refreshToken: refreshToken,
        deviceId: deviceId,
        user: AuthUser.fromJson(decoded),
      );
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> saveSession(AuthSession session) async {
    await _storage.write(key: _kAccessToken, value: session.accessToken);
    await _storage.write(key: _kRefreshToken, value: session.refreshToken);
    await _storage.write(key: _kDeviceId, value: session.deviceId);
    await _storage.write(
      key: _kUserJson,
      value: jsonEncode(session.user.toJson()),
    );
  }

  @override
  Future<void> clearSession() async {
    await _storage.delete(key: _kAccessToken);
    await _storage.delete(key: _kRefreshToken);
    await _storage.delete(key: _kUserJson);
  }

  @override
  Future<String> getOrCreateDeviceId() async {
    final existing = await _storage.read(key: _kDeviceId);
    if (existing != null && existing.length >= 4) {
      return existing;
    }
    final generated = 'android-${_uuid.v4()}';
    await _storage.write(key: _kDeviceId, value: generated);
    return generated;
  }

  @override
  Future<String?> readLocaleCode() => _storage.read(key: _kLocaleCode);

  @override
  Future<void> saveLocaleCode(String localeCode) {
    return _storage.write(key: _kLocaleCode, value: localeCode);
  }
}

class InMemoryTokenStorage implements TokenStorage {
  InMemoryTokenStorage({
    AuthSession? initialSession,
    String? deviceId,
    String? localeCode,
  })  : _session = initialSession,
        _deviceId = deviceId ?? 'test-device-0001',
        _localeCode = localeCode;

  AuthSession? _session;
  final String _deviceId;
  String? _localeCode;

  @override
  Future<AuthSession?> readSession() async => _session;

  @override
  Future<void> saveSession(AuthSession session) async {
    _session = session;
  }

  @override
  Future<void> clearSession() async {
    _session = null;
  }

  @override
  Future<String> getOrCreateDeviceId() async => _deviceId;

  @override
  Future<String?> readLocaleCode() async => _localeCode;

  @override
  Future<void> saveLocaleCode(String localeCode) async {
    _localeCode = localeCode;
  }
}
