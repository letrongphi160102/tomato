import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { ProfileView } from '@/components/profile/profile-view';
import { sanitizeRedirectPath } from '@/lib/auth-client';
import { getServerI18n } from '@/lib/i18n/server';
import { resolveServerAuthState, type ServerAuthState } from '@/modules/auth/server-session';
import { ProfileDomainError, getProfileService, type UserProfileDto } from '@/modules/profile';
import { SocialDomainError, getSocialService } from '@/modules/social';

export const dynamic = 'force-dynamic';

interface UserProfilePageProps {
  readonly params: Promise<{ readonly handle: string }>;
}

function safeDecodeHandle(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

type ResolvedProfileLookup =
  | { readonly kind: 'unauthenticated'; readonly decodedHandle: string }
  | { readonly kind: 'not_found' }
  | {
      readonly kind: 'ok';
      readonly profile: UserProfileDto;
      readonly authState: Extract<ServerAuthState, { readonly status: 'authenticated' }>;
    };

/**
 * Use `React.cache` to deduplicate session and bidirectional block checks across `generateMetadata`
 * and `UserProfilePage` within a single SSR request:
 * - If unauthenticated, the account does not exist, or a bidirectional block is active (A blocks B or B blocks A):
 *   NEVER leak the name, handle, avatar, or bio in `<title>` / OpenGraph, and return a uniform HTTP 404.
 */
const resolveProfileForRequest = cache(
  async (rawHandle: string): Promise<ResolvedProfileLookup> => {
    const decodedHandle = safeDecodeHandle(rawHandle);
    const authState = await resolveServerAuthState();

    if (authState.status !== 'authenticated') {
      return { kind: 'unauthenticated', decodedHandle };
    }

    try {
      const result = await getProfileService().getProfileByHandle(
        authState.principal,
        decodedHandle,
        { skipRateLimit: true },
      );
      if (!result.profile) {
        return { kind: 'not_found' };
      }
      return { kind: 'ok', profile: result.profile, authState };
    } catch (error) {
      if (
        (error instanceof ProfileDomainError && error.status === 404) ||
        (error instanceof SocialDomainError && error.status === 404)
      ) {
        return { kind: 'not_found' };
      }
      throw error;
    }
  },
);

export async function generateMetadata({ params }: UserProfilePageProps): Promise<Metadata> {
  const { handle } = await params;
  const resolved = await resolveProfileForRequest(handle);

  if (resolved.kind !== 'ok') {
    const { t } = await getServerI18n();
    return {
      title: t('profile.unavailableTitle'),
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `@${resolved.profile.handle} — Tomato`,
    robots: { index: false, follow: false },
  };
}

export default async function UserProfilePage({ params }: UserProfilePageProps) {
  const { handle } = await params;
  const resolved = await resolveProfileForRequest(handle);

  if (resolved.kind === 'unauthenticated') {
    const safeNext = sanitizeRedirectPath(`/u/${encodeURIComponent(resolved.decodedHandle)}`, '/');
    const loginTarget = safeNext !== '/' ? `/login?next=${encodeURIComponent(safeNext)}` : '/login';
    redirect(loginTarget);
  }

  if (resolved.kind === 'not_found') {
    notFound();
  }

  const { profile, authState } = resolved;

  let pendingFollowRequestsCount = 0;
  if (profile.isOwnProfile) {
    const privacyState = await getSocialService().getOwnPrivacySettings(authState.principal);
    pendingFollowRequestsCount = privacyState.privacy.pendingFollowRequestsCount;
  }

  return (
    <ProfileView
      key={profile.public_id}
      initialProfile={profile}
      initialPendingRequestsCount={pendingFollowRequestsCount}
    />
  );
}
