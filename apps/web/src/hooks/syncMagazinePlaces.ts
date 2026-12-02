import type { CollectionAfterChangeHook, CollectionBeforeDeleteHook } from 'payload'
import { releasePlaces, restorePlaces } from '../lib/magazine-places'

/** The statuses that give a form's numbers back (as hooks/releaseListingNumber). */
const FREES_NUMBERS = new Set(['rejected', 'abandoned', 'lapsed'])

/**
 * Keeps a business's magazine places (collections/MagazinePlaces) in step with
 * its form, in the same transaction as the business's own write
 * (1 December 2026):
 *
 * - Rejected, abandoned or lapsed, trashed, or made a sample: every place
 *   gives its number back, as hooks/releaseListingNumber does for a listing's
 *   own number. The number is kept in `releasedNumber`.
 * - Lapsed and re-opened (back to awaiting the downpayment): every place gets
 *   its number again. The payment engine checked nobody took one since; the
 *   unique index on (issue, number) still refuses a race, which rolls the
 *   re-open back.
 *
 * A second write on another collection, so it is safe here (unlike the
 * business's own number, which must change in the business's own write).
 */
export const syncMagazinePlaces: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  const status = (doc?.submission?.status ?? null) as string | null
  const before = (previousDoc?.submission?.status ?? null) as string | null
  const frees = FREES_NUMBERS.has(status ?? '') || Boolean(doc?.deletedAt) || doc?.isSample === true
  if (frees) {
    await releasePlaces(req.payload, doc.id, req)
  } else if (before === 'lapsed' && status === 'awaiting_downpayment') {
    await restorePlaces(req.payload, doc.id, req)
  }
  return doc
}

/**
 * A business deleted for good takes its places with it: `business_id` is NOT
 * NULL with `on delete set null`, so the rows must go first (the same reason as
 * hooks/cleanupPlaceSessions).
 */
export const deleteMagazinePlaces: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'magazine-places',
    where: { business: { equals: id } },
    overrideAccess: true,
    req,
  } as never)
}
