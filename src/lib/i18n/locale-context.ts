import * as React from 'react';

import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/config';
import { viMessages } from '@/lib/i18n/messages/vi';
import { createTranslator, type CountTranslatorFn, type TranslatorFn } from '@/lib/i18n/translate';
import type { I18nMessages } from '@/lib/i18n/types';

export interface LocaleContextValue {
  readonly locale: Locale;
  readonly messages: I18nMessages;
  readonly isSwitchingLocale: boolean;
  readonly setLocale: (nextLocale: Locale) => Promise<void>;
}

const DEFAULT_LOCALE_CONTEXT_VALUE: LocaleContextValue = {
  locale: DEFAULT_LOCALE,
  messages: viMessages,
  isSwitchingLocale: false,
  setLocale: async () => undefined,
};

export const LocaleContext = React.createContext<LocaleContextValue>(DEFAULT_LOCALE_CONTEXT_VALUE);

export function useLocale(): LocaleContextValue {
  return React.useContext(LocaleContext);
}

export interface UseI18nResult extends LocaleContextValue {
  readonly t: TranslatorFn;
  readonly tCount: CountTranslatorFn;
}

export function useI18n(): UseI18nResult {
  const ctx = React.useContext(LocaleContext);
  const translator = React.useMemo(() => createTranslator(ctx.messages), [ctx.messages]);
  return React.useMemo(
    () => ({
      ...ctx,
      t: translator.t,
      tCount: translator.tCount,
    }),
    [ctx, translator],
  );
}

export function useT(): TranslatorFn {
  return useI18n().t;
}
