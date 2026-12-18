import { Link } from '../i18n/routing'
import { pageHref } from '../lib/collection-page'
import { pageWindow } from '../lib/page-window'

/**
 * Page numbers under a list: the directory, the sections, the article index.
 *
 * Keep prefetch off to avoid a server render for every number. Only clean
 * paths are followed. Filter and trip combinations can grow without bound.
 */
export function Pagination({
  page,
  totalPages,
  base,
  className = 'mt-16',
}: {
  page: number
  totalPages: number
  base: string
  className?: string
}) {
  if (totalPages <= 1) return null
  return (
    <nav
      className={`${className} flex flex-wrap items-center justify-center gap-1 sm:gap-2`}
      aria-label="Pagination"
    >
      {pageWindow(page, totalPages).map((n, i) =>
        n === 'gap' ? (
          <span key={`gap-${i}`} aria-hidden className="text-ink-500 px-1">
            &hellip;
          </span>
        ) : (
          <Link
            key={n}
            href={pageHref(base, n)}
            prefetch={false}
            rel={
              base.includes('?')
                ? 'nofollow'
                : n === page - 1
                  ? 'prev'
                  : n === page + 1
                    ? 'next'
                    : undefined
            }
            aria-current={n === page ? 'page' : undefined}
            className={
              n === page
                ? 'bg-cedar-900 text-surface-base inline-flex min-h-11 min-w-11 items-center justify-center rounded-md font-mono text-xs tabular-nums'
                : 'text-ink-500 hover:bg-surface-raised hover:text-ink-900 inline-flex min-h-11 min-w-11 items-center justify-center font-mono text-xs tabular-nums transition-colors'
            }
          >
            {n}
          </Link>
        ),
      )}
    </nav>
  )
}
