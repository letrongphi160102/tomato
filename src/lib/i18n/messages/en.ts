import { enAuth } from '@/lib/i18n/messages/en/auth';
import { enCalls } from '@/lib/i18n/messages/en/calls';
import { enCinema } from '@/lib/i18n/messages/en/cinema';
import { enCommon } from '@/lib/i18n/messages/en/common';
import { enDiary } from '@/lib/i18n/messages/en/diary';
import { enErrors } from '@/lib/i18n/messages/en/errors';
import { enGames } from '@/lib/i18n/messages/en/games';
import { enMessagesSlice } from '@/lib/i18n/messages/en/messages';
import { enMuseum } from '@/lib/i18n/messages/en/museum';
import { enNavigation } from '@/lib/i18n/messages/en/navigation';
import { enProfile } from '@/lib/i18n/messages/en/profile';
import { enSettings } from '@/lib/i18n/messages/en/settings';
import type { I18nMessages } from '@/lib/i18n/types';

export const enMessages: I18nMessages = {
  common: enCommon,
  auth: enAuth,
  navigation: enNavigation,
  profile: enProfile,
  messages: enMessagesSlice,
  calls: enCalls,
  settings: enSettings,
  games: enGames,
  diary: enDiary,
  cinema: enCinema,
  museum: enMuseum,
  errors: enErrors,
};
