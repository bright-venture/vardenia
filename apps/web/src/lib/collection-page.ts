import { notFound } from 'next/navigation'

/** Only unfiltered collections get crawlable paths. Filters and trips stay shareable. */
export function pageHref(base: string, page: number): string {
  if (page === 1) return base
  return base.includes('?') ? `${base}&page=${page}` : `${base}/page/${page}`
}

/** The clean path wins over a query parameter. Keep old ?page= links working. */
export function collectionPage<T extends { page?: string | string[] }>(
  base: string,
  segment: string | undefined,
  query: T,
) {
  const value = segment ?? query.page ?? '1'
  // Reject duplicate parameters, decimals and huge offsets before a database read.
  if (typeof value !== 'string' || !/^[1-9]\d{0,3}$/.test(value)) notFound()
  const page = Number(value)
  if (segment !== undefined && page === 1) notFound()
  // Campaign tags don't change the results or the page's canonical URL.
  const filtered = Object.keys(query).some(
    (key) => key !== 'page' && !/^(utm_|gclid$|fbclid$|msclkid$)/i.test(key),
  )
  return { page, filtered, path: filtered ? base : pageHref(base, page) }
}

export function checkPageRange(page: number, totalPages: number) {
  // An empty collection still has a first page.
  if (page > 1 && page > totalPages) notFound()
}
