import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { HumanMuseumLoader } from '@/components/science-museum/experience/human-museum-loader';
import { LOCALE_COOKIE_NAME, loadLocaleMessages, parseLocaleCookie } from '@/lib/i18n';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = parseLocaleCookie(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const messages = await loadLocaleMessages(locale);

  return {
    title: messages.common.titles.scienceMuseumHuman,
    description: messages.museum.lobby.humanCardDescription,
  };
}

export default async function HumanEvolutionExhibitPage() {
  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fscience_museum%2Fhuman');
  }

  return <HumanMuseumLoader />;
}
