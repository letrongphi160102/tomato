'use client';

import * as React from 'react';
import * as Sentry from '@sentry/nextjs';

import {
  DEFAULT_LOCALE,
  loadLocaleMessages,
  readLocaleFromDocumentCookie,
  viMessages,
  type I18nMessages,
  type Locale,
} from '@/lib/i18n';

interface GlobalErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const [locale, setLocale] = React.useState<Locale>(DEFAULT_LOCALE);
  const [messages, setMessages] = React.useState<I18nMessages>(viMessages);

  React.useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  // Read the persisted locale cookie strictly inside `useEffect` to prevent SSR/client hydration mismatches.
  React.useEffect(() => {
    let active = true;
    const savedLocale = readLocaleFromDocumentCookie();
    if (savedLocale !== 'en') {
      return;
    }
    void loadLocaleMessages('en').then((enDict) => {
      if (!active) {
        return;
      }
      setLocale('en');
      setMessages(enDict);
      document.documentElement.lang = 'en';
    });
    return () => {
      active = false;
    };
  }, []);

  const copy = messages.common.globalError;

  return (
    <html lang={locale} data-theme="system" suppressHydrationWarning>
      <body className="flex min-h-screen items-center justify-center bg-background px-4 font-sans text-foreground">
        <main className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center text-card-foreground shadow-sm">
          <h1 className="text-lg font-semibold text-foreground">{copy.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {copy.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
