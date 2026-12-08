import { Global, Module } from '@nestjs/common';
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

@Global()
@Module({
  providers: [
    { provide: SMS_PROVIDER, useClass: MockSmsProvider },
    { provide: FCM_PROVIDER, useClass: MockFcmProvider },
    { provide: WHATSAPP_PROVIDER, useClass: MockWhatsAppProvider },
    { provide: VOICE_CALL_PROVIDER, useClass: MockVoiceCallProvider },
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
