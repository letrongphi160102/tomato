import type { viMessages } from '@/lib/i18n/messages/vi';

export type DeepMessageShape<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : DeepMessageShape<T[K]>;
};

export type DotNestedKey<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${DotNestedKey<T[K]>}`;
}[keyof T & string];

export type I18nMessages = DeepMessageShape<typeof viMessages>;
export type I18nKey = DotNestedKey<typeof viMessages>;
export type InterpolationParams = Readonly<Record<string, string | number>>;
