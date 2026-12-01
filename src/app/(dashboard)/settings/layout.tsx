import type { ReactNode } from 'react';

import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import { SettingsSidebarNav } from '@/components/settings/settings-sidebar-nav';

export default function SettingsLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="space-y-6">
      <SettingsPageHeader />

      <div className="grid gap-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-20">
          <SettingsSidebarNav />
        </aside>
        <section className="min-w-0">{children}</section>
      </div>
    </div>
  );
}
