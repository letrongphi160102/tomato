import { DEFAULT_LOCALE, isValidLocale, type Locale } from '@/lib/i18n/config';
import { viMessages } from '@/lib/i18n/messages/vi';
import type { I18nKey, I18nMessages, InterpolationParams } from '@/lib/i18n/types';

const loadedMessagesCache = new Map<Locale, I18nMessages>([['vi', viMessages]]);
let pendingEnMessagesPromise: Promise<I18nMessages> | null = null;

/**
 * Resolve a dot-separated translation key from the active dictionary,
 * silently falling back to `viMessages` if a runtime entry is ever missing.
 */
export function getMessageByKey(messages: I18nMessages, key: I18nKey): string {
  const segments = key.split('.');
  let current: unknown = messages;
  for (const segment of segments) {
    if (typeof current !== 'object' || current === null || !(segment in current)) {
      current = undefined;
      break;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  if (typeof current === 'string' && current.length > 0) {
    return current;
  }

  let fallback: unknown = viMessages;
  for (const segment of segments) {
    if (typeof fallback !== 'object' || fallback === null || !(segment in fallback)) {
      return key;
    }
    fallback = (fallback as Record<string, unknown>)[segment];
  }
  return typeof fallback === 'string' ? fallback : key;
}

/**
 * Safely interpolate `{variable}` tokens in a translation template without HTML injection.
 */
export function interpolateTemplate(template: string, params?: InterpolationParams): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (fullMatch, tokenName: string) => {
    if (Object.prototype.hasOwnProperty.call(params, tokenName)) {
      return String(params[tokenName]);
    }
    return fullMatch;
  });
}

export type TranslatorFn = (key: I18nKey, params?: InterpolationParams) => string;

export type CountTranslatorFn = (
  oneKey: I18nKey,
  otherKey: I18nKey,
  count: number,
  params?: InterpolationParams,
) => string;

export interface I18nTranslator {
  readonly t: TranslatorFn;
  readonly tCount: CountTranslatorFn;
}

export function createTranslator(messages: I18nMessages): I18nTranslator {
  const t: TranslatorFn = (key, params) => {
    const template = getMessageByKey(messages, key);
    return interpolateTemplate(template, params);
  };

  const tCount: CountTranslatorFn = (oneKey, otherKey, count, params) => {
    const safeCount = Number.isFinite(count) ? count : 0;
    const key = safeCount === 1 ? oneKey : otherKey;
    return t(key, { count: safeCount, ...params });
  };

  return { t, tCount };
}

export function getCachedLocaleMessages(locale: Locale): I18nMessages | null {
  return loadedMessagesCache.get(locale) ?? null;
}

export function seedLocaleMessagesCache(locale: Locale, messages: I18nMessages): void {
  if (isValidLocale(locale)) {
    loadedMessagesCache.set(locale, messages);
  }
}

/**
 * Load dictionary messages for the requested locale.
 * - `'vi'` is returned synchronously from memory (`viMessages`).
 * - `'en'` is dynamically imported on demand and cached so default `'vi'` visits never download English copy.
 */
export async function loadLocaleMessages(locale: Locale): Promise<I18nMessages> {
  const safeLocale = isValidLocale(locale) ? locale : DEFAULT_LOCALE;
  const cached = loadedMessagesCache.get(safeLocale);
  if (cached) {
    return cached;
  }

  if (safeLocale === 'en') {
    if (!pendingEnMessagesPromise) {
      pendingEnMessagesPromise = import('@/lib/i18n/messages/en')
        .then((mod) => {
          loadedMessagesCache.set('en', mod.enMessages);
          return mod.enMessages;
        })
        .catch(() => viMessages)
        .finally(() => {
          pendingEnMessagesPromise = null;
        });
    }
    return pendingEnMessagesPromise;
  }

  return viMessages;
}
