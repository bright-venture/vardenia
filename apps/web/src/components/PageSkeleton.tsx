import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

/**
 * What a page looks like while the server is still rendering it.
 *
 * # The problem this solves
 *
 * Eight routes read `searchParams` - the directory, the seven sections, search,
 * the article list, the account and partner pages. Reading the query string
 * makes a route dynamic, and Next cannot prefetch a dynamic route's output. With
 * no loading boundary it also has nothing to show while it waits, so a click
 * leaves the reader on the old page, with no spinner and no change, until the
 * server replies. Measured against production that is around 450ms of a page
 * that appears to have ignored the click.
 *
 * A `loading.tsx` changes what Next does on both ends: it prefetches this
 * skeleton with the route, and paints it the instant a link is clicked. The
 * server render then streams in behind it. The total time is the same; the
 * difference is whether anything happens when you press the thing.
 *
 * # Why the shapes are approximate
 *
 * Close enough that the page does not jump when the real content lands, not so
 * close that it looks like content and gets read. Only the decorative shapes
 * are hidden from assistive technology. The busy
 * landmark remains exposed, with a localized status outside it so aria-busy
 * does not defer the loading announcement until after the fallback unmounts.
 */

function Skeleton({
  children,
  className,
  embedded = false,
}: {
  children: ReactNode
  className: string
  embedded?: boolean
}) {
  const t = useTranslations('common')
  const Container = embedded ? 'section' : 'main'
  return (
    <>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <Container aria-busy="true" aria-label={t('loading')} className={className}>
        <div aria-hidden="true" className="animate-pulse motion-reduce:animate-none">
          {children}
        </div>
      </Container>
    </>
  )
}

function Bar({ className }: { className: string }) {
  return <div className={`bg-surface-sunken ${className}`} />
}

/** The heading block every page opens with. */
function Header({ wide }: { wide?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <Bar className="h-3 w-28" />
      <Bar className={wide ? 'h-10 w-72' : 'h-9 w-56'} />
    </div>
  )
}

/** A grid of listing or article cards. */
function CardGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Bar className="aspect-[4/3] w-full" />
          <Bar className="h-4 w-3/4" />
          <Bar className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  )
}

/** Rows of filter chips, as the directory and the sections show. */
function ChipRows({ rows = 2 }: { rows?: number }) {
  const widths = ['w-16', 'w-24', 'w-20', 'w-28', 'w-20', 'w-24']
  return (
    <div className="mt-8 flex flex-col gap-3">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex flex-wrap gap-2">
          {widths.map((w, i) => (
            <Bar key={i} className={`h-9 ${w}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** The browse pages: a heading, filters, and a grid. */
export function ListingsSkeleton({ filters = 2 }: { filters?: number }) {
  return (
    <Skeleton className="mx-auto max-w-6xl px-6 py-16">
      <Header wide />
      <Bar className="mt-4 h-3 w-20" />
      <ChipRows rows={filters} />
      <CardGrid />
    </Skeleton>
  )
}

/** Search: a heading, the box, and nothing else until a query runs. */
export function SearchSkeleton() {
  return (
    <Skeleton className="mx-auto max-w-6xl px-6 py-16">
      <Header />
      <Bar className="mt-6 h-11 w-full max-w-xl" />
      <CardGrid count={3} />
    </Skeleton>
  )
}

/** The account and partner pages: a heading and a stack of booking cards. */
export function RecordsSkeleton({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <Skeleton embedded={embedded} className={embedded ? 'py-8' : 'mx-auto max-w-3xl px-6 py-16'}>
      <Header />
      <div className="mt-12 flex flex-col gap-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="border-ink-100 flex flex-col gap-3 rounded-md border p-5">
            <Bar className="h-4 w-40" />
            <Bar className="h-3 w-56" />
            <Bar className="h-3 w-32" />
          </div>
        ))}
      </div>
    </Skeleton>
  )
}
