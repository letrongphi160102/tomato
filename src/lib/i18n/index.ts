export {
  buildLocaleSetCookieString,
  DEFAULT_LOCALE,
  isValidLocale,
  LOCALE_BCP47_TAG,
  LOCALE_COOKIE_MAX_AGE_SECONDS,
  LOCALE_COOKIE_NAME,
  parseLocaleCookie,
  readLocaleFromCookieHeader,
  readLocaleFromDocumentCookie,
  SUPPORTED_LOCALES,
  type Locale,
} from '@/lib/i18n/config';
export {
  API_ERROR_CODE_KEYS,
  E2EE_ERROR_CODE_KEYS,
  translateApiError,
  translateE2eeError,
  translateFieldDetails,
  translateValidationMessage,
  type TranslateApiErrorInput,
} from '@/lib/i18n/error-translator';
export {
  formatCallDurationClock,
  formatLocalizedCallEventLabel,
  formatLocalizedConversationShortTime,
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatLocalizedExactMessageTooltipTime,
  formatLocalizedMessageMenuTimestamp,
  formatLocalizedMessageTimeDivider,
  formatLocalizedNumber,
  formatLocalizedPresenceStatus,
  formatLocalizedRelativeTime,
  getLocalizedRouteTitle,
} from '@/lib/i18n/formatters';
export { viMessages } from '@/lib/i18n/messages/vi';
export {
  createTranslator,
  getCachedLocaleMessages,
  getMessageByKey,
  interpolateTemplate,
  loadLocaleMessages,
  seedLocaleMessagesCache,
  type CountTranslatorFn,
  type I18nTranslator,
  type TranslatorFn,
} from '@/lib/i18n/translate';
export type {
  DeepMessageShape,
  DotNestedKey,
  I18nKey,
  I18nMessages,
  InterpolationParams,
} from '@/lib/i18n/types';
