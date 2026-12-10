import type { Payload } from 'payload'
import { OCCUPYING_STATUSES } from '@vardenia/core'
import { addDays, beirutDate } from './beirut'
import { stayNights } from './room-availability'

/**
 * The nights a guest house cannot be booked, for the guest's calendar
 * (10 December 2026). Airbnb, Vrbo and Booking.com all grey out taken nights
 * before the guest picks dates; ours used to let them pick blind and refuse
 * after.
 *
 * A night is taken when a pending or confirmed stay holds it (a pending
 * request holds the whole property, see core OCCUPYING_STATUSES) or the owner
 * closed that day. Only dates leave: no reference, guest or status, so the
 * calendar says what Airbnb's says and nothing more. Check-out day is not a
 * taken night: a guest leaving at 11:00 and the next arriving at 15:00 is the
 * normal turnover, and the booking service allows it. The owner's cleaning
 * nights (core stayCleaningNights) are taken too: that many before each
 * stay's first night and after its check-out.
 *
 * Shown as a guide only. The booking service still decides, so a night taken
 * between loading the calendar and sending the request is refused as before.
 */

/** How far ahead the calendar reads, in days: a year and a day, like the stay cap. */
export const TAKEN_NIGHTS_DAYS = 366

export interface StayLike {
  start: string | Date
  end: string | Date
}

export interface ClosedSpan {
  startsOn: string
  endsOn: string
}

/** Every taken night between `from` and `to` (Beirut dates, inclusive), sorted. Pure. */
export function takenNightsOf(
  stays: readonly StayLike[],
  closures: readonly ClosedSpan[],
  from: string,
  to: string,
  cleaningNights = 0,
): string[] {
  const taken = new Set<string>()
  const keep = (day: string) => {
    if (day >= from && day <= to) taken.add(day)
  }
  for (const stay of stays) {
    const start = new Date(stay.start)
    const end = new Date(stay.end)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue
    const nights = stayNights(start, end)
    nights.forEach(keep)
    for (let k = 1; k <= cleaningNights; k++) {
      keep(addDays(nights[0]!, -k))
      keep(addDays(nights[nights.length - 1]!, k))
    }
  }
  for (const span of closures) {
    const first = span.startsOn.slice(0, 10) < from ? from : span.startsOn.slice(0, 10)
    const last = span.endsOn.slice(0, 10) > to ? to : span.endsOn.slice(0, 10)
    for (
      let day = first, n = 0;
      day <= last && n <= TAKEN_NIGHTS_DAYS;
      day = addDays(day, 1), n++
    ) {
      keep(day)
    }
  }
  return [...taken].sort()
}

/** Reads the stays and closures for a listing and returns its taken nights from today. */
export async function takenNights(
  payload: Payload,
  businessId: number | string,
  now: Date = new Date(),
  cleaningNights = 0,
): Promise<{ from: string; to: string; nights: string[] }> {
  const from = beirutDate(now)
  const to = addDays(from, TAKEN_NIGHTS_DAYS)
  const [stays, closures] = await Promise.all([
    payload.find({
      collection: 'bookings',
      depth: 0,
      limit: 500,
      pagination: false,
      overrideAccess: true,
      where: {
        and: [
          { business: { equals: businessId } },
          { status: { in: [...OCCUPYING_STATUSES] } },
          // Earlier stays too, whose cleaning nights reach today.
          { end: { greater_than: new Date(now.getTime() - 3 * 86_400_000).toISOString() } },
          {
            start: {
              less_than: new Date(
                now.getTime() + (TAKEN_NIGHTS_DAYS + 2) * 86_400_000,
              ).toISOString(),
            },
          },
        ],
      },
      select: { start: true, end: true },
    }),
    payload.find({
      collection: 'closures',
      depth: 0,
      limit: 200,
      pagination: false,
      overrideAccess: true,
      where: {
        and: [
          { business: { equals: businessId } },
          { startsOn: { less_than_equal: to } },
          { endsOn: { greater_than_equal: from } },
        ],
      },
      select: { startsOn: true, endsOn: true },
    }),
  ])
  const nights = takenNightsOf(
    stays.docs.map((doc) => ({
      start: String((doc as { start?: unknown }).start ?? ''),
      end: String((doc as { end?: unknown }).end ?? ''),
    })),
    closures.docs.map((doc) => ({
      startsOn: String((doc as { startsOn?: unknown }).startsOn ?? ''),
      endsOn: String((doc as { endsOn?: unknown }).endsOn ?? ''),
    })),
    from,
    to,
    cleaningNights,
  )
  return { from, to, nights }
}
