export const SMS_PROVIDER = Symbol('SMS_PROVIDER');
export const FCM_PROVIDER = Symbol('FCM_PROVIDER');
export const WHATSAPP_PROVIDER = Symbol('WHATSAPP_PROVIDER');
export const VOICE_CALL_PROVIDER = Symbol('VOICE_CALL_PROVIDER');
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface SendMessageResult {
  providerMessageId: string;
  delivered: boolean;
}

export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<SendMessageResult>;
  sendOrderAlertNudge(phone: string, orderNumber: string): Promise<SendMessageResult>;
}

export interface FcmDataMessage {
  tokens: string[];
  data: Record<string, string>;
}

export interface FcmProvider {
  sendHighPriorityData(message: FcmDataMessage): Promise<SendMessageResult>;
}

export interface WhatsAppProvider {
  sendTemplate(
    phone: string,
    templateKey: string,
    params: Record<string, string>,
  ): Promise<SendMessageResult>;
}

export interface VoiceCallProvider {
  triggerAutomatedOrderCall(phone: string, orderNumber: string): Promise<SendMessageResult>;
}

export interface StoredImageResult {
  thumbUrl: string;
  cardUrl: string;
}

export interface StorageProvider {
  saveSanitizedImage(buffer: Buffer, folder: string): Promise<StoredImageResult>;
}
