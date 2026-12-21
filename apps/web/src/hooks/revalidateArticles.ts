import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

/**
 * Clears the saved public pages when a published article changes (14 December
 * 2026).
 *
 * Articles appear on their own page, the magazine, the issues and the home
 * page, which are now kept for a day (the performance audit), so an edit must
 * clear them rather than wait. A whole-site clear, as the Settings save does:
 * article edits are rare and the pages that show one are many. A draft that was
 * never published clears nothing, so autosaves cost nothing.
 */
const isPublished = (doc: unknown) =>
  (doc as { _status?: string } | null | undefined)?._status === 'published'

const clear = async () => {
  try {
    const { revalidatePath } = await import('next/cache')
    revalidatePath('/', 'layout')
  } catch {
    // Outside a Next request (CLI imports, migrations) there is no cache to clear.
  }
}

export const revalidateArticlesAfterChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
}) => {
  if (isPublished(doc) || isPublished(previousDoc)) await clear()
  return doc
}

export const revalidateArticlesAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  if (isPublished(doc)) await clear()
  return doc
}
