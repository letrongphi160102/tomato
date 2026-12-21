'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { refreshAuthSession, sanitizeRedirectPath } from '@/lib/auth-client';
import { useT } from '@/lib/i18n/locale-context';

export interface SilentSessionGateProps {
  /**
   * - `home`: on `/` with an expired Access Token and a valid Refresh Token -> silent refresh, then refresh the Server Component tree.
   * - `auth-redirect`: on `/login` or `/register` with a valid Refresh Token -> silent refresh, then redirect to `nextPath`.
   * - `protected`: on a protected route (`/settings/*`) with a valid Refresh Token -> silent refresh and reload, or fall back to `/login`.
   */
  readonly mode: 'home' | 'auth-redirect' | 'protected';
  readonly nextPath?: string;
  readonly fallback?: React.ReactNode;
}

export function SilentSessionGate({ mode, nextPath = '/', fallback }: SilentSessionGateProps) {
  const router = useRouter();
  const t = useT();
  const safeNextPath = sanitizeRedirectPath(nextPath, '/');
  const [phase, setPhase] = React.useState<'checking' | 'redirecting' | 'fallback'>('checking');

  React.useEffect(() => {
    let active = true;

    async function tryRestoreSession() {
      const refreshed = await refreshAuthSession();
      if (!active) {
        return;
      }

      if (refreshed) {
        setPhase('redirecting');
        if (mode === 'auth-redirect') {
          if (safeNextPath === '/science_museum' || safeNextPath.startsWith('/science_museum/')) {
            // Crosses scoped CSP boundary so /science_museum/** acquires 'wasm-unsafe-eval' + blob: connect-src.
            window.location.assign(safeNextPath);
            return;
          }
          router.replace(safeNextPath);
          router.refresh();
          return;
        }
        router.refresh();
        return;
      }

      if (mode === 'protected') {
        const loginTarget =
          safeNextPath !== '/' ? `/login?next=${encodeURIComponent(safeNextPath)}` : '/login';
        router.replace(loginTarget);
        return;
      }

      setPhase('fallback');
    }

    void tryRestoreSession();
    return () => {
      active = false;
    };
  }, [mode, safeNextPath, router]);

  if (phase === 'fallback') {
    return <>{fallback ?? null}</>;
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          {phase === 'redirecting'
            ? t('auth.sessionGate.redirecting')
            : t('auth.sessionGate.restoring')}
        </p>
      </div>
    </div>
  );
}
