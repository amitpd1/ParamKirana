import 'package:flutter/foundation.dart';

/// Compile-time environment configuration passed via `--dart-define`.
///
/// Staging build example:
/// ```bash
/// flutter build apk --release --split-per-abi \
///   --dart-define=API_BASE_URL=https://staging.paramkirana.in \
///   --dart-define=APP_BASE_URL=https://staging.paramkirana.in
/// ```
class AppConfig {
  const AppConfig._();

  static const String _rawApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static const String storefrontBaseUrl = String.fromEnvironment(
    'APP_BASE_URL',
    defaultValue: 'https://paramkirana.in',
  );

  static String get apiBaseUrl => resolveApiBaseUrl(
        rawApiBaseUrl: _rawApiBaseUrl,
        isReleaseMode: kReleaseMode,
      );

  static String resolveApiBaseUrl({
    required String rawApiBaseUrl,
    required bool isReleaseMode,
  }) {
    final trimmed = rawApiBaseUrl.trim();
    if (trimmed.isNotEmpty) {
      return normalizeBaseUrl(trimmed);
    }
    return isReleaseMode ? 'https://paramkirana.in' : 'http://10.0.2.2:4000';
  }

  static String normalizeBaseUrl(String rawBaseUrl) {
    final trimmed = rawBaseUrl.trim();
    if (trimmed.isEmpty) {
      return 'https://paramkirana.in';
    }
    return trimmed.replaceAll(RegExp(r'/+$'), '');
  }

  static String displayHost({String baseUrl = storefrontBaseUrl}) {
    final normalized = normalizeBaseUrl(baseUrl);
    return normalized.replaceFirst(
      RegExp(r'^https?://', caseSensitive: false),
      '',
    );
  }

  static String storeDisplayLink(
    String slug, {
    String baseUrl = storefrontBaseUrl,
  }) {
    final cleanSlug = slug.trim().replaceFirst(RegExp(r'^/+'), '');
    return '${displayHost(baseUrl: baseUrl)}/$cleanSlug';
  }

  static String storeUrl(
    String slug, {
    String baseUrl = storefrontBaseUrl,
  }) {
    final cleanSlug = slug.trim().replaceFirst(RegExp(r'^/+'), '');
    return '${normalizeBaseUrl(baseUrl)}/$cleanSlug';
  }

  static String deliveryHelperUrl(
    String path, {
    String baseUrl = storefrontBaseUrl,
  }) {
    final trimmed = path.trim();
    if (RegExp(r'^https?://', caseSensitive: false).hasMatch(trimmed)) {
      return trimmed;
    }
    final normalizedPath = trimmed.startsWith('/') ? trimmed : '/$trimmed';
    return '${normalizeBaseUrl(baseUrl)}$normalizedPath';
  }
}
