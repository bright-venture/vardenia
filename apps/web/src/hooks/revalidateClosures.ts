import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, Payload } from 'payload'
import { clearListingPages } from './revalidateListings'

/**
 * A closed date shows on the guest listing page at once (Task 13, "live on the
 * next load").
 *
 * The page is prerendered and kept for an hour, and the closed-dates notice is
 * part of it, so a partner who adds, moves or removes a closure would not see
 * it on the guest page for up to an hour. The closure's listing page is cleared
 * at every language through the same helper the listing hook uses. A closure
 * does not change a directory card, so the directory cache is left alone.
 *
 * Fires for owner and staff saves alike, and for server-side writes with access
 * overridden, because it is a collection hook. Allowed to fail outside a Next
 * request, like the others.
 */
async function clearClosureListing(payload: Payload, business: unknown) {
  const id =
    typeof business === 'object' && business !== null ? (business as { id?: unknown }).id : business
  if (typeof id !== 'number' && typeof id !== 'string') return
  try {
    const doc = await payload.findByID({
      collection: 'businesses',
      id,
      depth: 0,
      overrideAccess: true,
      select: { slug: true },
    })
    await clearListingPages([(doc as { slug?: string | null }).slug])
  } catch {
    // The listing is gone: nothing to clear.
  }
}

export const revalidateClosuresAfterChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  req,
}) => {
  await clearClosureListing(req.payload, (doc as { business?: unknown }).business)
  // guardClosureWrite refuses a move between listings, but clear the old one
  // too in case a staff migration did it.
  const before = (previousDoc as { business?: unknown } | undefined)?.business
  if (before !== undefined && before !== (doc as { business?: unknown }).business) {
    await clearClosureListing(req.payload, before)
  }
  return doc
}

export const revalidateClosuresAfterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
  await clearClosureListing(req.payload, (doc as { business?: unknown }).business)
  return doc
}
