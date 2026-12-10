import { timingSafeEqual } from 'node:crypto'
import type { Payload } from 'payload'
import { STAY_ANSWER_HOURS, isWholePropertyStay } from '@vardenia/core'

/**
 * Requests nobody answered, declined when their time arrives.
 *
 * A booking request stays `pending` until the venue accepts or declines it.
 * Before this, one the venue never answered stayed pending for ever: the guest
 * never heard back, could not tell whether to turn up, and the request kept
 * counting as a held place. Now, once its start time has passed, it is set to
 * cancelled and the guest gets the "no answer from the venue" email.
 *
 * # What runs it
 *
 * A Netlify scheduled function (netlify/functions/expire-bookings.mts) calls
 * POST /booking/expire every hour, with CRON_SECRET as a bearer token (every
 * 15 minutes until 16 November 2026). So a request is declined at most about an
 * hour after its start time.
 *
 * # What it writes, and what it does not
 *
 * Through Payload, so the booking guard checks the transition and the status
 * hooks run. `context.autoDeclined` tells notifyBookingStatus to send the
 * guest the expired email and to leave the venue alone: the request was
 * theirs to answer. No `answeredAt` is stamped, because nobody answered, so
 * the venue's answer-time figures are not flattered by it.
 *
 * # Guest houses: 24 hours to answer (10 December 2026)
 *
 * A pending request holds a guest house whole, so waiting for check-in let one
 * unanswered request block the dates for weeks. A guest house request is also
 * declined once it has waited core STAY_ANSWER_HOURS (24) unanswered, as
 * Airbnb and Vrbo do; `context.answerWindowHours` gives the guest the "not
 * answered within 24 hours" wording. Restaurants and hotels keep the start rule.
 */

/**
 * Requests declined in one run; the rest wait for the next, an hour on.
 * Small because each one sends an email and the route has the length of one
 * serverless invocation to finish in.
 */
export const EXPIRY_BATCH = 20

export interface ExpiryResult {
  declined: number
  failed: number
}

export async function expireUnansweredBookings(
  payload: Payload,
  now: Date = new Date(),
): Promise<ExpiryResult> {
  const byStart = await payload.find({
    collection: 'bookings',
    where: {
      and: [{ status: { equals: 'pending' } }, { start: { less_than_equal: now.toISOString() } }],
    },
    sort: 'start',
    limit: EXPIRY_BATCH,
    depth: 0,
    overrideAccess: true,
  })
  const windowed = await guestHouseRequestsPastWindow(
    payload,
    now,
    EXPIRY_BATCH - byStart.docs.length,
  )
  const due = {
    docs: [
      ...byStart.docs.map((doc) => ({ doc, window: false })),
      ...windowed.map((doc) => ({ doc, window: true })),
    ],
  }

  const result: ExpiryResult = { declined: 0, failed: 0 }

  for (const { doc: booking, window } of due.docs) {
    /**
     * Written as "this booking, if it is STILL pending" rather than by id.
     *
     * The venue may accept the request between the read above and this write.
     * By id, the write would then cancel a booking that had just been confirmed,
     * and the guest would be told nobody answered. With the status in the
     * condition, an answered request simply matches nothing. guardBookingWrite
     * refuses the same thing again, for the instant between the two.
     */
    try {
      const outcome = await payload.update({
        collection: 'bookings',
        where: { and: [{ id: { equals: booking.id } }, { status: { equals: 'pending' } }] },
        data: { status: 'cancelled' },
        depth: 0,
        overrideAccess: true,
        context: {
          autoDeclined: true,
          ...(window ? { answerWindowHours: STAY_ANSWER_HOURS } : {}),
        },
      })
      result.declined += outcome.docs.length
      result.failed += outcome.errors.length
    } catch {
      result.failed += 1
    }
  }

  return result
}

/**
 * Guest house requests still pending after the answer window, whose check-in
 * has not come yet (those are the start rule's). Read in two steps: the old
 * pending requests, then which of their listings are guest houses.
 */
async function guestHouseRequestsPastWindow(payload: Payload, now: Date, room: number) {
  if (room <= 0) return []
  const cutoff = new Date(now.getTime() - STAY_ANSWER_HOURS * 3_600_000)
  const old = await payload.find({
    collection: 'bookings',
    where: {
      and: [
        { status: { equals: 'pending' } },
        { createdAt: { less_than_equal: cutoff.toISOString() } },
        { start: { greater_than: now.toISOString() } },
      ],
    },
    sort: 'createdAt',
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  if (old.docs.length === 0) return []
  const businessOf = (doc: { business?: unknown }) => {
    const value = doc.business
    return Number(typeof value === 'object' && value ? (value as { id?: unknown }).id : value)
  }
  const ids = [...new Set(old.docs.map(businessOf).filter(Number.isFinite))]
  const listings = await payload.find({
    collection: 'businesses',
    where: { id: { in: ids } },
    limit: ids.length,
    depth: 0,
    overrideAccess: true,
    select: { subcategories: true },
  })
  const guestHouses = new Set(
    listings.docs
      .filter((doc) =>
        isWholePropertyStay(((doc as { subcategories?: unknown }).subcategories as string[]) ?? []),
      )
      .map((doc) => Number(doc.id)),
  )
  return old.docs.filter((doc) => guestHouses.has(businessOf(doc))).slice(0, room)
}

/**
 * Whether a request carries the scheduler's secret.
 *
 * No secret configured means no request is accepted: an endpoint that cancels
 * bookings must not be open because a variable was forgotten. Compared in
 * constant time, so the response time says nothing about how much matched.
 */
export function isSchedulerRequest(
  authorization: string | null,
  secret: string | undefined = process.env.CRON_SECRET,
): boolean {
  const expected = secret?.trim()
  if (!expected || !authorization) return false

  const given = Buffer.from(authorization)
  const wanted = Buffer.from(`Bearer ${expected}`)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}
