import { Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { getPathname } from '../i18n/routing'
import { InstantSearch } from './InstantSearch'

/**
 * The search box.
 *
 * Still a plain form with a GET at heart: without JavaScript, or before
 * hydration, submitting navigates to `/search?q=...`, a real URL a reader can
 * bookmark, share or reload. With JavaScript, InstantSearch shows results as
 * the reader types, searched in the browser (21 December 2026), and submitting
 * opens the results page without a full page reload.
 *
 * `action` has to be built with `getPathname` rather than written as "/search":
 * with `localePrefix: 'as-needed'` the Arabic page lives at /ar/search, and a
 * hardcoded path would drop an Arabic reader into the English results.
 */
export function SearchForm({
  locale,
  initial = '',
  autoFocus = false,
  compact = false,
}: {
  locale: Locale
  initial?: string
  autoFocus?: boolean
  compact?: boolean
}) {
  const t = useTranslations()
  const label = t('search.title')

  return (
    <InstantSearch
      locale={locale}
      action={getPathname({ href: '/search', locale })}
      initial={initial}
      autoFocus={autoFocus}
      minLength={compact ? 2 : undefined}
      required={compact}
      label={label}
      placeholder={compact ? t('search.compact') : t('search.placeholder')}
      seeAll={t('search.seeAll', { query: '{query}' })}
      inputClassName="text-ink-900 placeholder:text-ink-500 w-full min-w-0 bg-transparent px-5 py-4"
    >
      <button
        type="submit"
        aria-label={label}
        className="bg-cedar-900 text-surface-base hover:bg-gold-700 shrink-0 px-6 text-sm font-semibold transition-colors"
      >
        {compact ? <Search aria-hidden className="size-5" /> : label}
      </button>
    </InstantSearch>
  )
}
