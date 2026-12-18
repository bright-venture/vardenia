/**
 * Locale configuration shared by web (next-intl) and mobile.
 *
 * English is the default and lives at the root; every other locale is prefixed.
 * A reader picks a language with the switcher (LanguageSwitcher); nothing is
 * guessed from the browser (see i18n/routing).
 *
 * Each locale has its own interface catalogue. Content and search metadata
 * still need separate editorial review before advertising additional locales.
 *
 * # Direction is derived here and nowhere else
 *
 * Arabic and Urdu are RTL. Every layout that needs direction reads
 * `dirFor(locale)`, so a new RTL locale never means hunting for a hardcoded
 * `dir="ltr"` that silently breaks it.
 *
 */

export const LOCALES = ['en', 'ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'en'

/**
 * Locales approved for search alternates. This is intentionally separate
 * from UI availability and the locales supported by the CMS.
 */
export const TRANSLATED_LOCALES = ['en', 'ar'] as const
export type ContentLocale = Locale

/**
 * The locale to query the CMS in for a given UI locale.
 *
 * The CMS now localizes content over every UI locale (see the localization
 * block in payload.config and the locale-expansion migration), so this is the
 * identity - the raw locale is a valid data locale. It stays as a named function
 * because every Payload `find` with a `locale` goes through it, which is the one
 * place to change if the data locales and UI locales ever diverge again. Fields
 * with no translation fall back to English via `fallback: true`.
 */
export function dataLocale(locale: Locale): ContentLocale {
  return locale
}

export const LOCALE_META = {
  en: { label: 'English', nativeLabel: 'English', dir: 'ltr', hreflang: 'en' },
  ar: { label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl', hreflang: 'ar' },
  fr: { label: 'French', nativeLabel: 'Français', dir: 'ltr', hreflang: 'fr' },
  es: { label: 'Spanish', nativeLabel: 'Español', dir: 'ltr', hreflang: 'es' },
  pt: { label: 'Portuguese', nativeLabel: 'Português', dir: 'ltr', hreflang: 'pt' },
  ru: { label: 'Russian', nativeLabel: 'Русский', dir: 'ltr', hreflang: 'ru' },
  zh: { label: 'Chinese', nativeLabel: '中文', dir: 'ltr', hreflang: 'zh' },
  hi: { label: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr', hreflang: 'hi' },
  bn: { label: 'Bengali', nativeLabel: 'বাংলা', dir: 'ltr', hreflang: 'bn' },
  ur: { label: 'Urdu', nativeLabel: 'اردو', dir: 'rtl', hreflang: 'ur' },
} as const satisfies Record<
  Locale,
  { label: string; nativeLabel: string; dir: 'ltr' | 'rtl'; hreflang: string }
>

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value)
}

export function dirFor(locale: Locale): 'ltr' | 'rtl' {
  return LOCALE_META[locale].dir
}

/**
 * Numbers stay Western-Arabic (1234) even in Arabic copy - Lebanese readers
 * expect Latin digits for prices and phone numbers, and mixing numeral systems
 * across print and digital looks amateurish.
 */
export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(
    locale === 'ar' ? 'ar-LB-u-nu-latn' : locale === 'en' ? 'en-LB' : locale + '-u-nu-latn',
  ).format(value)
}

export function formatDate(value: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-LB-u-nu-latn' : locale === 'en' ? 'en-LB' : locale + '-u-nu-latn',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    },
  ).format(value)
}

// Taxonomy display labels for the eight UI languages beyond English and Arabic.
export { taxonomyLabel, sectionLabel, sectionDescription } from './taxonomy'
