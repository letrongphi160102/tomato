import type { ReactNode } from 'react';

import { AuthCenteredShell } from '@/components/auth/auth-centered-shell';

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <AuthCenteredShell>{children}</AuthCenteredShell>;
}
