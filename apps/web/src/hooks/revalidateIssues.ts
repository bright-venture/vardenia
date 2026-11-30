import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

/**
 * The public pages that show issues, as route patterns.
 *
 * Each is prerendered and kept for an hour (`revalidate = 3600`), and when the
 * hour runs out the first visitor still gets the old copy while a new one is
 * built. Nothing cleared them when an issue changed, so on 30 November 2026,
 * after the eight 2026 issues were created and All Lebanon's slug became
 * `all-lebanon-2026`, the archive still listed only the old All Lebanon and
 * linked its old address, whose reader asked `/read/issue/all-lebanon` for a PDF
 * that no longer existed: "The reader could not load this PDF".
 *
 * Patterns rather than addresses: a pattern clears every page of the route,
 * whatever its slug (the old one included) and in every language, English's
 * rewritten `/en/...` copy too.
 */
export const ISSUE_PAGES = [
  '/(frontend)/[locale]',
  '/(frontend)/[locale]/magazine',
  '/(frontend)/[locale]/magazine/issues',
  '/(frontend)/[locale]/magazine/issues/[slug]',
] as const

const clear = async () => {
  try {
    const { revalidatePath } = await import('next/cache')
    for (const route of ISSUE_PAGES) revalidatePath(route, 'page')
  } catch {
    // Outside a Next request (scripts, migrations): nothing is cached there.
  }
}

/** An issue saved or deleted, or a magazine PDF replaced: the pages showing it go. */
export const revalidateIssuesAfterChange: CollectionAfterChangeHook = async ({ doc }) => {
  await clear()
  return doc
}

export const revalidateIssuesAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  await clear()
  return doc
}
