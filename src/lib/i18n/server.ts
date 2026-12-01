import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';

import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  parseLocaleCookie,
  type Locale,
} from '@/lib/i18n/config';
import {
  createTranslator,
  loadLocaleMessages,
  type CountTranslatorFn,
  type TranslatorFn,
} from '@/lib/i18n/translate';
import type { I18nMessages } from '@/lib/i18n/types';

/**
 * Resolve the active locale from the incoming request cookie (`tomato_locale`).
 * Falls back safely to `'vi'` when invoked outside a Next.js request context (e.g. direct unit tests).
 */
export const getServerLocale = cache(async (): Promise<Locale> => {
  try {
    const cookieStore = await cookies();
    return parseLocaleCookie(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  } catch {
    return DEFAULT_LOCALE;
  }
});

export interface ServerI18nContext {
  readonly locale: Locale;
  readonly messages: I18nMessages;
  readonly t: TranslatorFn;
  readonly tCount: CountTranslatorFn;
}

export const getServerI18n = cache(async (): Promise<ServerI18nContext> => {
  const locale = await getServerLocale();
  const messages = await loadLocaleMessages(locale);
  const { t, tCount } = createTranslator(messages);
  return { locale, messages, t, tCount };
});
