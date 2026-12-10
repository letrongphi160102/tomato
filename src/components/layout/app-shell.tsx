import type { ReactNode } from 'react';

import { CallProvider } from '@/components/calls/call-provider';
import { AppTopBar } from '@/components/layout/app-top-bar';
import { ChatStoreProvider } from '@/components/messages/chat-store-provider';
import { FloatingMessagesLauncher } from '@/components/messages/floating-messages-launcher';
import { RealtimePresenceProvider } from '@/components/realtime/realtime-presence-provider';
import type { PublicUserProfile } from '@/modules/auth/session.service';
import type { UserProfileDto } from '@/modules/profile';

export interface AppShellProps {
  readonly user: PublicUserProfile;
  readonly profile?: Pick<UserProfileDto, 'handle' | 'avatarUrl'>;
  readonly initialShowActiveStatus?: boolean;
  readonly initialShowReadReceipts?: boolean;
  readonly initialAccessTokenRemainingMs?: number;
  readonly children: ReactNode;
}

export function AppShell({
  user,
  profile,
  initialShowActiveStatus = true,
  initialShowReadReceipts = true,
  initialAccessTokenRemainingMs,
  children,
}: AppShellProps) {
  return (
    <RealtimePresenceProvider
      currentUserPublicId={user.public_id}
      initialShowActiveStatus={initialShowActiveStatus}
      initialShowReadReceipts={initialShowReadReceipts}
      initialAccessTokenRemainingMs={initialAccessTokenRemainingMs}
    >
      <ChatStoreProvider currentUserPublicId={user.public_id}>
        <CallProvider currentUserPublicId={user.public_id}>
          <div className="tomato-canvas-atmosphere flex min-h-dvh flex-col bg-canvas">
            <AppTopBar
              user={user}
              avatarUrl={profile?.avatarUrl ?? null}
              handle={profile?.handle ?? user.username}
            />
            <div className="flex flex-1">
              <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-3.5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 md:py-7">
                {children}
              </main>
            </div>
            <FloatingMessagesLauncher />
          </div>
        </CallProvider>
      </ChatStoreProvider>
    </RealtimePresenceProvider>
  );
}
