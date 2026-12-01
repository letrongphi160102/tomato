'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

import {
  buildLocaleSetCookieString,
  DEFAULT_LOCALE,
  getLocalizedRouteTitle,
  isValidLocale,
  loadLocaleMessages,
  seedLocaleMessagesCache,
  viMessages,
  type I18nMessages,
  type Locale,
} from '@/lib/i18n';
import { LocaleContext, type LocaleContextValue } from '@/lib/i18n/locale-context';

export interface LocaleProviderProps {
  readonly initialLocale: Locale;
  readonly initialMessages?: I18nMessages;
  readonly children: React.ReactNode;
}

export function LocaleProvider({ initialLocale, initialMessages, children }: LocaleProviderProps) {
  const safeInitialLocale = isValidLocale(initialLocale) ? initialLocale : DEFAULT_LOCALE;
  const pathname = usePathname();

  const [locale, setLocaleState] = React.useState<Locale>(safeInitialLocale);
  const [messages, setMessages] = React.useState<I18nMessages>(() =>
    safeInitialLocale === 'vi' ? viMessages : (initialMessages ?? viMessages),
  );
  const [isSwitchingLocale, setIsSwitchingLocale] = React.useState(false);

  const localeRequestSeqRef = React.useRef(0);

  // Seed the in-memory dictionary cache when SSR hydrated English messages directly.
  React.useEffect(() => {
    if (safeInitialLocale === 'en' && initialMessages) {
      seedLocaleMessagesCache('en', initialMessages);
    }
  }, [initialMessages, safeInitialLocale]);

  // Keep `<html lang>` synchronized with active locale.
  React.useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  // Synchronize `document.title` live on locale or route transitions (skips `/u/[handle]` so profile titles stay intact).
  React.useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const nextTitle = getLocalizedRouteTitle(pathname, messages);
    if (nextTitle) {
      document.title = nextTitle;
    }
  }, [messages, pathname]);

  const setLocale = React.useCallback(async (nextLocale: Locale) => {
    if (!isValidLocale(nextLocale)) {
      return;
    }

    const requestSeq = ++localeRequestSeqRef.current;
    setIsSwitchingLocale(true);

    try {
      const nextMessages = await loadLocaleMessages(nextLocale);
      if (requestSeq !== localeRequestSeqRef.current) {
        return;
      }

      if (typeof document !== 'undefined') {
        const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
        document.cookie = buildLocaleSetCookieString(nextLocale, { isHttps });
        document.documentElement.lang = nextLocale;
      }

      setMessages(nextMessages);
      setLocaleState(nextLocale);
    } finally {
      if (requestSeq === localeRequestSeqRef.current) {
        setIsSwitchingLocale(false);
      }
    }
  }, []);

  const contextValue = React.useMemo<LocaleContextValue>(
    () => ({
      locale,
      messages,
      isSwitchingLocale,
      setLocale,
    }),
    [isSwitchingLocale, locale, messages, setLocale],
  );

  return <LocaleContext.Provider value={contextValue}>{children}</LocaleContext.Provider>;
}
