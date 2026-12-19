import 'package:flutter_test/flutter_test.dart';
import 'package:paramkirana_owner/core/config/app_config.dart';

void main() {
  group('AppConfig', () {
    test('provides safe defaults for debug emulator vs release HTTPS API URL', () {
      expect(
        AppConfig.resolveApiBaseUrl(rawApiBaseUrl: '', isReleaseMode: false),
        'http://10.0.2.2:4000',
      );
      expect(
        AppConfig.resolveApiBaseUrl(rawApiBaseUrl: '', isReleaseMode: true),
        'https://paramkirana.in',
      );
      expect(
        AppConfig.resolveApiBaseUrl(
          rawApiBaseUrl: '  https://staging.paramkirana.in/  ',
          isReleaseMode: true,
        ),
        'https://staging.paramkirana.in',
      );
      expect(AppConfig.storefrontBaseUrl, 'https://paramkirana.in');
    });

    test('normalizes staging base URLs for store links and delivery helper links', () {
      expect(
        AppConfig.displayHost(baseUrl: 'HTTPS://staging.paramkirana.in/'),
        'staging.paramkirana.in',
      );
      expect(
        AppConfig.storeDisplayLink(
          'ravi-stores',
          baseUrl: 'https://staging.paramkirana.in/',
        ),
        'staging.paramkirana.in/ravi-stores',
      );
      expect(
        AppConfig.storeUrl(
          '/ravi-stores',
          baseUrl: 'https://staging.paramkirana.in/',
        ),
        'https://staging.paramkirana.in/ravi-stores',
      );
      expect(
        AppConfig.deliveryHelperUrl(
          ' d/token-123 ',
          baseUrl: 'https://staging.paramkirana.in/',
        ),
        'https://staging.paramkirana.in/d/token-123',
      );
      expect(
        AppConfig.deliveryHelperUrl(
          'https://staging.paramkirana.in/d/already-full',
          baseUrl: 'https://paramkirana.in',
        ),
        'https://staging.paramkirana.in/d/already-full',
      );
    });
  });
}
