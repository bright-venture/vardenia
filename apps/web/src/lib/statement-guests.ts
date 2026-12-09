import type { Payload } from 'payload'
import { reviewAuthorName } from './review-service'

/**
 * Who each statement line was for: a first name and a last initial ("Rania H."),
 * the same form a review shows. Never the email or the full name.
 *
 * Read when a statement is shown, not stored on it: the lines keep only the
 * booking, and the name comes from the guest's account as it is now. The
 * lookup is for the bookings on one statement the caller has already checked
 * the reader may see, so it reads with access off.
 *
 * A booking or guest that cannot be found simply has no entry (or an empty
 * name), and the line shows no guest rather than failing the page.
 */
export async function statementGuestNames(
  payload: Payload,
  bookingIds: readonly (number | string)[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (bookingIds.length === 0) return names
  const found = await payload.find({
    collection: 'bookings',
    where: { id: { in: [...bookingIds] } },
    depth: 1,
    limit: bookingIds.length,
    pagination: false,
    overrideAccess: true,
    select: { customer: true },
  })
  for (const row of found.docs as unknown as { id: number | string; customer?: unknown }[]) {
    const customer = row.customer
    const full =
      typeof customer === 'object' && customer !== null
        ? String((customer as { name?: unknown }).name ?? '')
        : ''
    names.set(String(row.id), full.trim() ? reviewAuthorName(full) : '')
  }
  return names
}
