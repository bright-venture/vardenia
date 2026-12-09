import type { Payload } from 'payload'
import { isServiceListing } from '@vardenia/core'

export interface UpcomingClosure {
  startsOn: string
  endsOn: string
}

/** More than this on a public page stops being a notice and becomes a calendar. */
const MAX = 20

/**
 * The venue's closed dates that have not ended yet, soonest first, for the
 * guest listing page. `today` is the Beirut day as YYYY-MM-DD.
 *
 * Read with `overrideAccess: true` like `closedPeriods`: guests cannot read the
 * closures collection, and only the two dates leave this function (the venue's
 * private note and the rest of the row do not).
 */
export async function upcomingClosures(
  payload: Payload,
  businessId: number,
  today: string,
): Promise<UpcomingClosure[]> {
  const result = await payload.find({
    collection: 'closures',
    depth: 0,
    limit: MAX,
    pagination: false,
    overrideAccess: true,
    sort: 'startsOn',
    where: {
      and: [{ business: { equals: businessId } }, { endsOn: { greater_than_equal: today } }],
    },
    select: { startsOn: true, endsOn: true },
  })
  return (result.docs as { startsOn?: unknown; endsOn?: unknown }[])
    .map((doc) => {
      const startsOn = String(doc.startsOn ?? '')
      return { startsOn, endsOn: String(doc.endsOn ?? '') || startsOn }
    })
    .filter((p) => p.startsOn !== '' && p.endsOn >= today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .slice(0, MAX)
}

/**
 * What the listing page shows: a restaurant, hotel or guest house with booking
 * on (core isServiceListing, Task 12b). Closures refuse their table, room and
 * stay bookings alike (lib/booking-service). Any other kind of place is not
 * asked at all, so its page is exactly as before: Payload is only fetched for
 * those three. A failed read hides the notice rather than breaking the page.
 */
export async function closuresForListing(
  getPayload: () => Promise<Payload>,
  listing: { id: number; subcategories: string[]; bookable: boolean },
  today: string,
): Promise<UpcomingClosure[]> {
  if (!listing.bookable || !isServiceListing(listing.subcategories)) return []
  return getPayload()
    .then((payload) => upcomingClosures(payload, listing.id, today))
    .catch(() => [])
}
