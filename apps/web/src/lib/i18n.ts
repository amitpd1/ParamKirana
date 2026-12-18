import enMessages from '../messages/en.json';
import knMessages from '../messages/kn.json';

export const SUPPORTED_LOCALES = ['en', 'kn'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = 'en';

export type MessageKey = keyof typeof enMessages;
export type MessageDictionary = Record<MessageKey, string>;
export type MessageParams = Record<string, string | number>;

const MESSAGES_BY_LOCALE: Readonly<Record<SupportedLocale, MessageDictionary>> = {
  en: enMessages,
  kn: knMessages,
};

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return value === 'en' || value === 'kn';
}

export function normalizeLocale(input?: string | null): SupportedLocale {
  if (!input) {
    return DEFAULT_LOCALE;
  }
  const normalized = input.trim().toLowerCase().split(/[-_]/)[0];
  return isSupportedLocale(normalized) ? normalized : DEFAULT_LOCALE;
}

export function getMessages(locale?: string | null): MessageDictionary {
  return MESSAGES_BY_LOCALE[normalizeLocale(locale)];
}

export function formatMessage(template: string, params?: MessageParams): string {
  if (!params) {
    return template;
  }
  return template.replace(PLACEHOLDER_REGEX, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
}

export function t(locale: string | null | undefined, key: MessageKey, params?: MessageParams): string {
  const dict = getMessages(locale);
  const template = dict[key] ?? enMessages[key];
  return formatMessage(template, params);
}

export function createTranslator(locale?: string | null) {
  const resolvedLocale = normalizeLocale(locale);
  return (key: MessageKey, params?: MessageParams): string => t(resolvedLocale, key, params);
}

export function extractPlaceholders(template: string): string[] {
  const keys = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
    const token = match[1];
    if (token) {
      keys.add(token);
    }
  }
  return Array.from(keys).sort();
}
