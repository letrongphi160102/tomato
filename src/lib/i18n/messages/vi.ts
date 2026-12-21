import { viAuth } from '@/lib/i18n/messages/vi/auth';
import { viCalls } from '@/lib/i18n/messages/vi/calls';
import { viCinema } from '@/lib/i18n/messages/vi/cinema';
import { viCommon } from '@/lib/i18n/messages/vi/common';
import { viDiary } from '@/lib/i18n/messages/vi/diary';
import { viErrors } from '@/lib/i18n/messages/vi/errors';
import { viGames } from '@/lib/i18n/messages/vi/games';
import { viMessagesSlice } from '@/lib/i18n/messages/vi/messages';
import { viMuseum } from '@/lib/i18n/messages/vi/museum';
import { viNavigation } from '@/lib/i18n/messages/vi/navigation';
import { viProfile } from '@/lib/i18n/messages/vi/profile';
import { viSettings } from '@/lib/i18n/messages/vi/settings';

export const viMessages = {
  common: viCommon,
  auth: viAuth,
  navigation: viNavigation,
  profile: viProfile,
  messages: viMessagesSlice,
  calls: viCalls,
  settings: viSettings,
  games: viGames,
  diary: viDiary,
  cinema: viCinema,
  museum: viMuseum,
  errors: viErrors,
} as const;
