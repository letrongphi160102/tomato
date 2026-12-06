'use client';

import { ChangePasswordCard } from '@/components/settings/change-password-card';
import { MessagePinCard } from '@/components/settings/message-pin-card';
import { SecuritySessionsPanel } from '@/components/settings/security-sessions-panel';
import { useT } from '@/lib/i18n/locale-context';

export function SecuritySettingsSections() {
  const t = useT();

  return (
    <div className="space-y-5 sm:space-y-6">
      <ChangePasswordCard />

      <section id="message-pin" aria-label={t('settings.security.messagePinSectionAria')}>
        <MessagePinCard />
      </section>

      <section id="devices" aria-label={t('settings.security.devicesSectionAria')}>
        <SecuritySessionsPanel />
      </section>
    </div>
  );
}
