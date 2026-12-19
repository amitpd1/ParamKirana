import { Global, Module } from '@nestjs/common';
import {
  type ExternalProviderKind,
  resolveExternalProviderName,
} from '../common/env-security';
import { FcmHttpV1Provider } from './fcm-v1.provider';
import {
  FCM_PROVIDER,
  SMS_PROVIDER,
  STORAGE_PROVIDER,
  VOICE_CALL_PROVIDER,
  WHATSAPP_PROVIDER,
} from './interfaces';
import { LocalStorageProvider } from './local-storage.provider';
import {
  MockFcmProvider,
  MockSmsProvider,
  MockVoiceCallProvider,
  MockWhatsAppProvider,
} from './mock-providers';
import {
  DisabledFcmProvider,
  DisabledSmsProvider,
  DisabledVoiceCallProvider,
  DisabledWhatsAppProvider,
  WebhookSmsProvider,
} from './staging-providers';

function resolveAdapterOrThrow<T>(
  envVar: ExternalProviderKind,
  factories: Record<string, () => T>,
): T {
  const providerName = resolveExternalProviderName(envVar);
  const factory = factories[providerName];
  if (factory) {
    return factory();
  }
  throw new Error(
    `Provider "${providerName}" configured in ${envVar} is not wired in AdaptersModule yet. Refusing to silently fall back to Mock provider.`,
  );
}

@Global()
@Module({
  providers: [
    {
      provide: SMS_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('SMS_PROVIDER', {
          mock: () => new MockSmsProvider(),
          webhook: () => WebhookSmsProvider.fromEnv(),
          disabled: () => new DisabledSmsProvider(),
        }),
    },
    {
      provide: FCM_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('FCM_PROVIDER', {
          mock: () => new MockFcmProvider(),
          fcm: () => FcmHttpV1Provider.fromEnv(),
          'fcm-v1': () => FcmHttpV1Provider.fromEnv(),
          disabled: () => new DisabledFcmProvider(),
        }),
    },
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('WHATSAPP_PROVIDER', {
          mock: () => new MockWhatsAppProvider(),
          disabled: () => new DisabledWhatsAppProvider(),
        }),
    },
    {
      provide: VOICE_CALL_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('VOICE_CALL_PROVIDER', {
          mock: () => new MockVoiceCallProvider(),
          disabled: () => new DisabledVoiceCallProvider(),
        }),
    },
    { provide: STORAGE_PROVIDER, useClass: LocalStorageProvider },
  ],
  exports: [
    SMS_PROVIDER,
    FCM_PROVIDER,
    WHATSAPP_PROVIDER,
    VOICE_CALL_PROVIDER,
    STORAGE_PROVIDER,
  ],
})
export class AdaptersModule {}
