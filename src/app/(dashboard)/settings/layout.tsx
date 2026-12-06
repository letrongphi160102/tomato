import type { ReactNode } from 'react';

import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import { SettingsSidebarNav } from '@/components/settings/settings-sidebar-nav';

export default function SettingsLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="mx-auto w-full min-w-0 space-y-5 sm:space-y-6">
      <SettingsPageHeader />

      <div className="grid min-w-0 gap-5 lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-7">
        <aside className="min-w-0 lg:sticky lg:top-20">
          <SettingsSidebarNav />
        </aside>
        <section className="min-w-0">{children}</section>
      </div>
    </div>
  );
}
