import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { maskPhone } from '@paramkirana/shared';
import { appLogger } from '../common/logger';
import type {
  FcmDataMessage,
  FcmProvider,
  SendMessageResult,
  SmsProvider,
  VoiceCallProvider,
  WhatsAppProvider,
} from './interfaces';

@Injectable()
export class MockSmsProvider implements SmsProvider {
  async sendOtp(phone: string, _code: string): Promise<SendMessageResult> {
    const id = `mock-sms-${randomUUID()}`;
    appLogger.info({ recipientMasked: maskPhone(phone), providerMessageId: id }, 'Mock SMS OTP sent');
    return { providerMessageId: id, delivered: true };
  }

  async sendOrderAlertNudge(phone: string, orderNumber: string): Promise<SendMessageResult> {
    const id = `mock-sms-${randomUUID()}`;
    appLogger.info(
      { recipientMasked: maskPhone(phone), orderNumber, providerMessageId: id },
      'Mock SMS order nudge sent',
    );
    return { providerMessageId: id, delivered: true };
  }
}

@Injectable()
export class MockFcmProvider implements FcmProvider {
  async sendHighPriorityData(message: FcmDataMessage): Promise<SendMessageResult> {
    const id = `mock-fcm-${randomUUID()}`;
    appLogger.info(
      { tokenCount: message.tokens.length, type: message.data['type'], providerMessageId: id },
      'Mock high-priority data-only FCM dispatched',
    );
    return { providerMessageId: id, delivered: true };
  }
}

@Injectable()
export class MockWhatsAppProvider implements WhatsAppProvider {
  async sendTemplate(
    phone: string,
    templateKey: string,
    _params: Record<string, string>,
  ): Promise<SendMessageResult> {
    const id = `mock-wa-${randomUUID()}`;
    appLogger.info(
      { recipientMasked: maskPhone(phone), templateKey, providerMessageId: id },
      'Mock WhatsApp template sent',
    );
    return { providerMessageId: id, delivered: true };
  }
}

@Injectable()
export class MockVoiceCallProvider implements VoiceCallProvider {
  async triggerAutomatedOrderCall(
    phone: string,
    orderNumber: string,
  ): Promise<SendMessageResult> {
    const id = `mock-call-${randomUUID()}`;
    appLogger.info(
      { recipientMasked: maskPhone(phone), orderNumber, providerMessageId: id },
      'Mock automated voice call triggered',
    );
    return { providerMessageId: id, delivered: true };
  }
}
