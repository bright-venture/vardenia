import type { Payload } from 'payload'
import { eventNightFor, OCCUPYING_STATUSES, type EventNight } from '@vardenia/core'
import { addDays, beirutDate, beirutInstant } from './beirut'
import { hasUsableHours, sessionsOn, type DayKey, type OpeningHour } from './hours'
import { nightlyFree, stayNights } from './room-availability'
import { roomBookingsFor, roomTypesFor } from './room-booking'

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

/*
 * The same calendar for hotels and restaurants (14 December 2026). It reads
 * the rules booking already applies and changes none of them: a day crossed
 * out here is one the booking path would refuse anyway, and a day left free
 * can still be refused there (a time of day, a party size), in the sentence
 * the form already shows.
 */

/** Room counts the hotel calendar needs, as lib/room-availability reads them. */
type HotelInventory = Parameters<typeof nightlyFree>[0]
type HotelBooking = Parameters<typeof nightlyFree>[1][number]

/**
 * The nights a hotel cannot sell a single room: a closed day, or every active
 * room type with no room free (booked, blocked, or not open that night).
 * With no active room type, only closed days: the hotel then books without
 * rooms and the booking path decides.
 */
export function hotelFullNightsOf(
  types: readonly HotelInventory[],
  existing: readonly HotelBooking[],
  closures: readonly ClosedSpan[],
  from: string,
  to: string,
): string[] {
  const taken = new Set(takenNightsOf([], closures, from, to))
  const active = types.filter((type) => type.active !== false)
  if (active.length > 0) {
    const start = beirutInstant(from, '12:00')
    const end = beirutInstant(addDays(to, 1), '12:00')
    if (start && end) {
      const freeBy = new Map<string, number>()
      for (const type of active) {
        for (const { night, free } of nightlyFree(type, existing, { start, end })) {
          freeBy.set(night, (freeBy.get(night) ?? 0) + free)
        }
      }
      for (const [night, free] of freeBy) {
        if (free === 0 && night >= from && night <= to) taken.add(night)
      }
    }
  }
  return [...taken].sort()
}

const WEEKDAYS: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const weekdayOf = (day: string): DayKey => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!

/**
 * The days a restaurant takes no table: a closed day, or a weekday with no
 * session of its own and none running past midnight from the day before
 * (the two cases isOpenNow, which the booking path uses, accepts). No usable
 * hours means "not known", which the booking path accepts, so only closed
 * days are crossed out then.
 */
export function restaurantClosedDaysOf(
  hours: readonly OpeningHour[] | null | undefined,
  closures: readonly ClosedSpan[],
  from: string,
  to: string,
): string[] {
  const taken = new Set(takenNightsOf([], closures, from, to))
  const list = (Array.isArray(hours) ? hours : []) as OpeningHour[]
  if (hasUsableHours(list)) {
    for (let day = from, n = 0; day <= to && n <= TAKEN_NIGHTS_DAYS; day = addDays(day, 1), n++) {
      const key = weekdayOf(day)
      const yesterday = WEEKDAYS[(WEEKDAYS.indexOf(key) + 6) % 7]!
      const own = sessionsOn(list, key).length > 0
      const spill = sessionsOn(list, yesterday).some(({ opens, closes }) => closes <= opens)
      if (!own && !spill) taken.add(day)
    }
  }
  return [...taken].sort()
}

/** 06:00 in minutes: a nightlife night ends then (core nightOf), so earlier hours are the evening before's. */
const NIGHT_ENDS = 6 * 60

/**
 * The nights a nightlife venue takes no table (22 December 2026): a closed
 * day, an event night closed to bookings, or a night with no session. Unlike a
 * restaurant's days, a late session does not open the next day: in the
 * nightlife form 01:00 is still the night that was picked, so Friday's
 * 21:00-03:00 leaves Saturday closed, and hours listed as Saturday 00:00-04:00
 * count for Friday.
 */
export function nightlifeClosedNightsOf(
  hours: readonly OpeningHour[] | null | undefined,
  closures: readonly ClosedSpan[],
  eventNights: readonly EventNight[],
  from: string,
  to: string,
): string[] {
  const taken = new Set(takenNightsOf([], closures, from, to))
  const list = (Array.isArray(hours) ? hours : []) as OpeningHour[]
  const known = hasUsableHours(list)
  for (let day = from, n = 0; day <= to && n <= TAKEN_NIGHTS_DAYS; day = addDays(day, 1), n++) {
    if (eventNightFor(eventNights, day)?.closed) taken.add(day)
    if (!known) continue
    const own = sessionsOn(list, weekdayOf(day)).some(
      ({ opens, closes }) => closes <= opens || closes > NIGHT_ENDS,
    )
    const small = sessionsOn(list, weekdayOf(addDays(day, 1))).some(
      ({ opens }) => opens < NIGHT_ENDS,
    )
    if (!own && !small) taken.add(day)
  }
  return [...taken].sort()
}

async function closuresBetween(
  payload: Payload,
  businessId: number | string,
  from: string,
  to: string,
): Promise<ClosedSpan[]> {
  const result = await payload.find({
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
  })
  return result.docs.map((doc) => ({
    startsOn: String((doc as { startsOn?: unknown }).startsOn ?? ''),
    endsOn: String((doc as { endsOn?: unknown }).endsOn ?? ''),
  }))
}

/** A hotel's sold-out and closed nights for the next year. */
export async function hotelFullNights(
  payload: Payload,
  businessId: number,
  now: Date = new Date(),
): Promise<{ from: string; to: string; nights: string[] }> {
  const from = beirutDate(now)
  const to = addDays(from, TAKEN_NIGHTS_DAYS)
  const start = beirutInstant(from, '00:00') ?? now
  const end = beirutInstant(addDays(to, 1), '23:59') ?? now
  const [typesBy, existingBy, closures] = await Promise.all([
    roomTypesFor(payload, [businessId]),
    roomBookingsFor(payload, [businessId], start, end),
    closuresBetween(payload, businessId, from, to),
  ])
  return {
    from,
    to,
    nights: hotelFullNightsOf(
      typesBy.get(businessId) ?? [],
      existingBy.get(businessId) ?? [],
      closures,
      from,
      to,
    ),
  }
}

/** A restaurant's closed days for the next year. */
export async function restaurantClosedDays(
  payload: Payload,
  businessId: number | string,
  hours: readonly OpeningHour[] | null | undefined,
  now: Date = new Date(),
): Promise<{ from: string; to: string; nights: string[] }> {
  const from = beirutDate(now)
  const to = addDays(from, TAKEN_NIGHTS_DAYS)
  const closures = await closuresBetween(payload, businessId, from, to)
  return { from, to, nights: restaurantClosedDaysOf(hours, closures, from, to) }
}

/** A nightlife venue's closed nights for the next year. */
export async function nightlifeClosedNights(
  payload: Payload,
  businessId: number | string,
  hours: readonly OpeningHour[] | null | undefined,
  eventNights: readonly EventNight[],
  now: Date = new Date(),
): Promise<{ from: string; to: string; nights: string[] }> {
  const from = beirutDate(now)
  const to = addDays(from, TAKEN_NIGHTS_DAYS)
  const closures = await closuresBetween(payload, businessId, from, to)
  return { from, to, nights: nightlifeClosedNightsOf(hours, closures, eventNights, from, to) }
}
