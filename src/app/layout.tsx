import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/vietnamese-500.css';
import '@fontsource/jetbrains-mono/vietnamese-600.css';
import '@fontsource/jetbrains-mono/vietnamese-700.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';

import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';

import { LocaleProvider } from '@/components/i18n/locale-provider';
import { DisplayPreferencesProvider } from '@/components/settings/display-preferences-provider';
import { LOCALE_COOKIE_NAME, loadLocaleMessages, parseLocaleCookie } from '@/lib/i18n';
import { UI_PREFS_COOKIE_NAME, parseUiPreferencesCookie } from '@/lib/ui-preferences';

import './globals.css';

export const metadata: Metadata = {
  title: 'Tomato - Kết nối và khám phá cùng nhau',
  description: 'Tomato - Kết nối và khám phá cùng nhau.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Read `x-nonce` (attaches CSP nonces to framework scripts) alongside `tomato_ui_prefs` and `tomato_locale`
  // so Light / Dark / System theme and Vietnamese / English copy render directly during SSR with zero flash.
  const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
  const nonce = requestHeaders.get('x-nonce') ?? undefined;
  const initialPreferences = parseUiPreferencesCookie(cookieStore.get(UI_PREFS_COOKIE_NAME)?.value);
  const initialLocale = parseLocaleCookie(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const initialMessages = initialLocale === 'en' ? await loadLocaleMessages('en') : undefined;

  const initialHtmlClassName =
    initialPreferences.theme === 'dark'
      ? 'dark'
      : initialPreferences.theme === 'light'
        ? 'light'
        : undefined;

  return (
    <html
      lang={initialLocale}
      suppressHydrationWarning
      className={initialHtmlClassName}
      data-theme={initialPreferences.theme}
      data-csp-nonce={nonce ? 'enabled' : undefined}
    >
      <body className="min-h-dvh font-sans antialiased selection:bg-primary/15 selection:text-foreground">
        <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages}>
          <DisplayPreferencesProvider initialPreferences={initialPreferences}>
            {children}
          </DisplayPreferencesProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
