import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { maskPhone } from '@paramkirana/shared';
import { isLocalDevOrTest } from '../common/env-security';
import { appLogger } from '../common/logger';
import type {
  FcmDataMessage,
  FcmProvider,
  SendMessageResult,
  SmsProvider,
  VoiceCallProvider,
  WhatsAppProvider,
} from './interfaces';
import type { FetchLike } from './fcm-v1.provider';

const WEBHOOK_TIMEOUT_MS = 8_000;

export function resolveSmsWebhookConfig(env: NodeJS.ProcessEnv = process.env): {
  url: string;
  bearerToken?: string;
} {
  const rawUrl = env['SMS_WEBHOOK_URL']?.trim() ?? '';
  if (!rawUrl) {
    throw new Error('SMS_PROVIDER=webhook requires SMS_WEBHOOK_URL to be configured.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('SMS_WEBHOOK_URL must be a valid URL.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('SMS_WEBHOOK_URL must not contain embedded credentials; use SMS_WEBHOOK_TOKEN.');
  }
  if (!isLocalDevOrTest(env) && parsed.protocol !== 'https:') {
    throw new Error('SMS_WEBHOOK_URL must use https:// outside development/test environments.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('SMS_WEBHOOK_URL must use http:// or https://.');
  }

  const bearerToken = env['SMS_WEBHOOK_TOKEN']?.trim();
  if (bearerToken && /[\r\n]/.test(bearerToken)) {
    throw new Error('SMS_WEBHOOK_TOKEN must not contain newline characters.');
  }
  return {
    url: parsed.toString(),
    ...(bearerToken ? { bearerToken } : {}),
  };
}

/**
 * Generic open-source HTTP webhook SMS adapter (for private staging OTP relays or custom DLT gateways).
 * Never logs raw OTP codes or full phone numbers.
 */
@Injectable()
export class WebhookSmsProvider implements SmsProvider {
  constructor(
    private readonly webhookUrl: string,
    private readonly bearerToken?: string,
    private readonly fetchFn: FetchLike = fetch,
  ) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env): WebhookSmsProvider {
    const config = resolveSmsWebhookConfig(env);
    return new WebhookSmsProvider(config.url, config.bearerToken);
  }

  async sendOtp(phone: string, code: string): Promise<SendMessageResult> {
    return this.postEvent('sms.otp', maskPhone(phone), {
      event: 'sms.otp',
      phone,
      code,
      expiresInSeconds: 300,
      sentAtUtc: new Date().toISOString(),
    });
  }

  async sendOrderAlertNudge(phone: string, orderNumber: string): Promise<SendMessageResult> {
    return this.postEvent('sms.order_nudge', maskPhone(phone), {
      event: 'sms.order_nudge',
      phone,
      orderNumber,
      sentAtUtc: new Date().toISOString(),
    });
  }

  private async postEvent(
    eventName: string,
    maskedPhone: string,
    payload: Record<string, unknown>,
  ): Promise<SendMessageResult> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.bearerToken) {
      headers['Authorization'] = `Bearer ${this.bearerToken}`;
    }

    try {
      const response = await this.fetchFn(this.webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });

      const fallbackId = `webhook-sms-${randomUUID()}`;
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        appLogger.warn(
          { event: eventName, recipientMasked: maskedPhone, status: response.status },
          'Webhook SMS dispatch returned non-2xx status',
        );
        return { providerMessageId: fallbackId, delivered: false };
      }

      const body = (await response.json().catch(() => ({}))) as { id?: unknown };
      const providerMessageId =
        typeof body.id === 'string' && body.id.length > 0 ? body.id : fallbackId;
      appLogger.info(
        { event: eventName, recipientMasked: maskedPhone, providerMessageId },
        'Webhook SMS dispatched',
      );
      return { providerMessageId, delivered: true };
    } catch (error: unknown) {
      appLogger.warn(
        {
          event: eventName,
          recipientMasked: maskedPhone,
          err: error instanceof Error ? error.message : 'Unknown webhook error',
        },
        'Webhook SMS dispatch failed',
      );
      return { providerMessageId: `webhook-sms-err-${randomUUID()}`, delivered: false };
    }
  }
}

/**
 * Explicit disabled providers: never claim delivery succeeded (delivered: false)
 * and never log OTPs, tokens, or unmasked phone numbers.
 */
@Injectable()
export class DisabledSmsProvider implements SmsProvider {
  async sendOtp(phone: string, _code: string): Promise<SendMessageResult> {
    const id = `disabled-sms-${randomUUID()}`;
    appLogger.warn(
      { recipientMasked: maskPhone(phone), providerMessageId: id },
      'SMS provider is disabled; OTP SMS not sent',
    );
    return { providerMessageId: id, delivered: false };
  }

  async sendOrderAlertNudge(phone: string, orderNumber: string): Promise<SendMessageResult> {
    const id = `disabled-sms-${randomUUID()}`;
    appLogger.warn(
      { recipientMasked: maskPhone(phone), orderNumber, providerMessageId: id },
      'SMS provider is disabled; order nudge SMS not sent',
    );
    return { providerMessageId: id, delivered: false };
  }
}

@Injectable()
export class DisabledFcmProvider implements FcmProvider {
  async sendHighPriorityData(message: FcmDataMessage): Promise<SendMessageResult> {
    const id = `disabled-fcm-${randomUUID()}`;
    appLogger.warn(
      { tokenCount: message.tokens.length, type: message.data['type'], providerMessageId: id },
      'FCM provider is disabled; push notification not sent',
    );
    return { providerMessageId: id, delivered: false };
  }
}

@Injectable()
export class DisabledWhatsAppProvider implements WhatsAppProvider {
  async sendTemplate(
    phone: string,
    templateKey: string,
    _params: Record<string, string>,
  ): Promise<SendMessageResult> {
    const id = `disabled-wa-${randomUUID()}`;
    appLogger.info(
      { recipientMasked: maskPhone(phone), templateKey, providerMessageId: id },
      'Optional WhatsApp provider is disabled; skipping WhatsApp dispatch',
    );
    return { providerMessageId: id, delivered: false };
  }
}

@Injectable()
export class DisabledVoiceCallProvider implements VoiceCallProvider {
  async triggerAutomatedOrderCall(
    phone: string,
    orderNumber: string,
  ): Promise<SendMessageResult> {
    const id = `disabled-call-${randomUUID()}`;
    appLogger.info(
      { recipientMasked: maskPhone(phone), orderNumber, providerMessageId: id },
      'Optional voice call provider is disabled; skipping automated call',
    );
    return { providerMessageId: id, delivered: false };
  }
}
