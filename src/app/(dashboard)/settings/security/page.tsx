import type { Metadata } from 'next';

import { SecuritySettingsSections } from '@/components/settings/security-settings-sections';

export const metadata: Metadata = {
  title: 'Mật khẩu & Bảo mật — Tomato',
  description: 'Cập nhật mật khẩu và quản lý các thiết bị đã đăng nhập tài khoản Tomato của bạn.',
};

export const dynamic = 'force-dynamic';

export default function SecuritySettingsPage() {
  return <SecuritySettingsSections />;
}
