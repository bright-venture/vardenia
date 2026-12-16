import { Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { getPathname } from '../i18n/routing'

/**
 * The search box.
 *
 * A plain form with a GET, and no JavaScript at all. Submitting navigates to
 * `/search?q=...`, which is a real URL a reader can bookmark, share or reload -
 * the same reasoning as the directory filters, and it works before hydration and
 * without it.
 *
 * That also means this is a server component, so it costs nothing on a page that
 * is otherwise static. A client component here would pull the whole header into
 * the browser bundle to save one navigation.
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
    <form action={getPathname({ href: '/search', locale })} method="get" role="search">
      <label htmlFor="site-search" className="sr-only">
        {label}
      </label>

      {/*
        One bordered rectangle with the button flush inside it, rather than a
        rounded field and a rounded button with a gap. That is the design's
        treatment and it is the same shape as the masthead's search on the home
        page, which matters here more than usual: a reader who searched from the
        front page lands on this and should recognise the box they typed into.

        `focus-within` on the wrapper, because the focus ring has to be on the
        thing that looks like the control. A ring around the input alone would
        draw a rectangle inside a rectangle.
      */}
      <div className="border-ink-300 bg-surface-raised focus-within:border-gold-700 focus-within:ring-gold-300 flex items-stretch overflow-hidden rounded-md border transition-colors focus-within:ring-2">
        <input
          id="site-search"
          type="search"
          name="q"
          defaultValue={initial}
          autoFocus={autoFocus}
          minLength={compact ? 2 : undefined}
          required={compact}
          maxLength={80}
          placeholder={
            compact && locale === 'en' ? 'Hotels, food, articles' : t('search.placeholder')
          }
          // The site-wide focus outline would be clipped by this box into a
          // stray gold bar; the box's own ring shows focus instead (9 Dec 2026).
          className="text-ink-900 placeholder:text-ink-500 w-full min-w-0 bg-transparent px-5 py-4 outline-none focus-visible:!outline-none"
        />
        <button
          type="submit"
          aria-label={label}
          className="bg-cedar-900 text-surface-base hover:bg-gold-700 shrink-0 px-6 text-sm font-semibold transition-colors"
        >
          {compact ? <Search aria-hidden className="size-5" /> : label}
        </button>
      </div>
    </form>
  )
}
