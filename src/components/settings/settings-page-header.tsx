'use client';

import { useT } from '@/lib/i18n/locale-context';

export function SettingsPageHeader() {
  const t = useT();

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-foreground">
        {t('settings.layout.heading')}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('settings.layout.description')}</p>
    </div>
  );
}
