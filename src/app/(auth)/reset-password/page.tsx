import type { Metadata } from 'next';

import { ResetPasswordForm } from '@/components/auth/reset-password-form';

export const metadata: Metadata = {
  title: 'Đặt lại mật khẩu — Tomato',
  description: 'Tạo mật khẩu mới cho tài khoản Tomato của bạn.',
  // Defense-in-depth layer alongside the `Referrer-Policy: no-referrer` HTTP header set in proxy.ts.
  referrer: 'no-referrer',
};

export const dynamic = 'force-dynamic';

/**
 * Intentionally avoid reading `searchParams.token` in the Server Component so the sensitive token
 * is never embedded into the HTML/RSC payload sent to the browser; the client component reads it and immediately strips it from history.
 */
export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
