import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { SilentSessionGate } from '@/components/auth/silent-session-gate';
import { sanitizeRedirectPath } from '@/lib/auth-client';
import { resolveServerAuthState } from '@/modules/auth/server-session';

import './museum.css';

export const dynamic = 'force-dynamic';

export default async function MuseumLayout({ children }: Readonly<{ children: ReactNode }>) {
  const [requestHeaders, authState] = await Promise.all([headers(), resolveServerAuthState()]);
  const safeNextPath = sanitizeRedirectPath(
    requestHeaders.get('x-tomato-pathname'),
    '/science_museum',
  );

  if (authState.status === 'authenticated') {
    return <div className="museum-root min-h-dvh">{children}</div>;
  }

  if (authState.status === 'needs_refresh') {
    return <SilentSessionGate mode="protected" nextPath={safeNextPath} />;
  }

  const loginTarget =
    safeNextPath !== '/' ? `/login?next=${encodeURIComponent(safeNextPath)}` : '/login';
  redirect(loginTarget);
}
