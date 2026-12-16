import { Global, Module } from '@nestjs/common';
import {
  type ExternalProviderKind,
  resolveExternalProviderName,
} from '../common/env-security';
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

function resolveAdapterOrThrow<T>(
  envVar: ExternalProviderKind,
  createMock: () => T,
): T {
  const providerName = resolveExternalProviderName(envVar);
  if (providerName === 'mock') {
    return createMock();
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
      useFactory: () => resolveAdapterOrThrow('SMS_PROVIDER', () => new MockSmsProvider()),
    },
    {
      provide: FCM_PROVIDER,
      useFactory: () => resolveAdapterOrThrow('FCM_PROVIDER', () => new MockFcmProvider()),
    },
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('WHATSAPP_PROVIDER', () => new MockWhatsAppProvider()),
    },
    {
      provide: VOICE_CALL_PROVIDER,
      useFactory: () =>
        resolveAdapterOrThrow('VOICE_CALL_PROVIDER', () => new MockVoiceCallProvider()),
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
