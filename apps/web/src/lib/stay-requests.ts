import type { Payload, Where } from 'payload'
import { isWholePropertyStay } from '@vardenia/core'
import { remindVenueOfRequest } from './booking-email'
import { reportError } from './report'

/**
 * Hotel requests nobody answers (10 December 2026).
 *
 * A pending request holds its rooms (core OCCUPYING_STATUSES) for as long as it
 * stays pending, so a slow owner can keep nights off sale for weeks. So, for
 * hotels only:
 *
 *  - 24 hours after the request, the venue is reminded once by email
 *    (`bookings.ownerRemindedAt` records it);
 *  - 48 hours after the request, it is declined for lack of an answer, with
 *    the same "no answer from the venue" email to the guest that an expired
 *    request gets (`context.autoDeclined`), and the rooms go back on sale.
 *
 * Guest houses are not chased here (11 December 2026, owner's decision): they
 * keep their own 24-hour decline with no reminder (core STAY_ANSWER_HOURS,
 * lib/booking-expiry), which would always come first. A hotel also filed as a
 * guest house is booked as a whole property, so it follows that rule too.
 *
 * The existing rule is untouched and still the last stop: any pending request
 * is declined once its start has passed (lib/booking-expiry). Restaurants and
 * everything else keep their own rhythm. Run from the same hourly call as
 * that rule (POST /booking/expire), so a request is chased at most about an
 * hour after its time.
 */
export const STAY_REMINDER_HOURS = 24
export const STAY_RELEASE_HOURS = 48
/** Per kind of action, per run; the rest wait for the next hour. */
export const STAY_BATCH = 20

const HOUR_MS = 60 * 60 * 1000
const STAY_KINDS = ['hotels']

export interface StayChaseResult {
  reminded: number
  released: number
  failed: number
}

const idOf = (value: unknown): number | null => {
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  const n = Number(id)
  return Number.isFinite(n) ? n : null
}

export async function chaseStayRequests(
  payload: Payload,
  now: Date = new Date(),
): Promise<StayChaseResult> {
  const result: StayChaseResult = { reminded: 0, released: 0, failed: 0 }

  const stays = await payload.find({
    collection: 'businesses',
    where: { subcategories: { in: STAY_KINDS } },
    limit: 5000,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { name: true, subcategories: true },
  })
  const names = new Map(
    stays.docs
      .filter(
        (doc) =>
          !isWholePropertyStay(
            ((doc as { subcategories?: unknown }).subcategories as string[] | undefined) ?? [],
          ),
      )
      .map((doc) => [Number(doc.id), String(doc.name ?? '')]),
  )
  if (names.size === 0) return result
  const businesses = [...names.keys()]

  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR_MS).toISOString()
  const pending: Where[] = [
    { status: { equals: 'pending' } },
    { business: { in: businesses } },
    // A request whose start has passed is the expiry rule's.
    { start: { greater_than: now.toISOString() } },
  ]

  // 1. Release what has waited too long, oldest first.
  const overdue = await payload.find({
    collection: 'bookings',
    where: { and: [...pending, { createdAt: { less_than_equal: ago(STAY_RELEASE_HOURS) } }] },
    sort: 'createdAt',
    limit: STAY_BATCH,
    depth: 0,
    overrideAccess: true,
  })
  for (const booking of overdue.docs) {
    try {
      // "If still pending": the venue may have answered since the read.
      const outcome = await payload.update({
        collection: 'bookings',
        where: { and: [{ id: { equals: booking.id } }, { status: { equals: 'pending' } }] },
        data: { status: 'cancelled' },
        depth: 0,
        overrideAccess: true,
        context: { autoDeclined: true },
      })
      result.released += outcome.docs.length
      result.failed += outcome.errors.length
    } catch {
      result.failed += 1
    }
  }

  // 2. Remind the venue once, 24 hours in.
  const waiting = await payload.find({
    collection: 'bookings',
    where: {
      and: [
        ...pending,
        { createdAt: { less_than_equal: ago(STAY_REMINDER_HOURS) } },
        { ownerRemindedAt: { exists: false } },
      ],
    },
    sort: 'createdAt',
    limit: STAY_BATCH,
    depth: 1,
    overrideAccess: true,
  })
  for (const booking of waiting.docs) {
    try {
      const businessId = idOf(booking.business)
      if (businessId === null) continue
      const createdAt = new Date(String(booking.createdAt))
      // Marked first, so a failure to send cannot turn into an email every hour.
      const marked = await payload.update({
        collection: 'bookings',
        where: {
          and: [
            { id: { equals: booking.id } },
            { status: { equals: 'pending' } },
            { ownerRemindedAt: { exists: false } },
          ],
        },
        data: { ownerRemindedAt: now.toISOString() },
        depth: 0,
        overrideAccess: true,
      })
      if (marked.docs.length === 0) continue
      const customer = booking.customer as { name?: unknown } | number | null
      await remindVenueOfRequest({
        payload,
        businessId,
        businessName: names.get(businessId) ?? '',
        guestName:
          typeof customer === 'object' && customer !== null ? String(customer.name ?? '') : '',
        reference: String((booking as { reference?: unknown }).reference ?? ''),
        start: new Date(String(booking.start)),
        end: new Date(String(booking.end)),
        partySize: Number(booking.partySize ?? 1),
        roomType:
          typeof booking.roomType === 'string' && booking.roomType ? booking.roomType : undefined,
        releaseAt: new Date(createdAt.getTime() + STAY_RELEASE_HOURS * HOUR_MS),
      })
      result.reminded += 1
    } catch (error) {
      result.failed += 1
      await reportError(error, { source: 'booking.stay-reminder', level: 'warning' })
    }
  }

  return result
}
