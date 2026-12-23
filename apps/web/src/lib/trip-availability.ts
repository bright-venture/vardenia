import {
  eventNightFor,
  isNightlifeListing,
  isRestaurantListing,
  nightOf,
  seatingAreasOf,
  type DurationMode,
} from '@vardenia/core'
import { eventNightsOf, nightlifeConfigOf } from './nightlife-config'
import { anyAreaVerdict } from './seating-booking'
import { checkRestaurantRequest } from './restaurant-booking'
import { getPayload } from 'payload'
import { OCCUPYING_STATUSES, type BookingStatus } from '@vardenia/core'
import config from '../payload.config'
import {
  checkAvailability,
  resolveRules,
  type Availability,
  type BookingRules,
  type ClosedPeriod,
  type ExistingBooking,
} from './availability'
import type { OpeningHour } from './hours'
import { addDays } from './beirut'
import { tripInterval, type Trip } from './trip'
import {
  checkRoomRequest,
  hotelHasSpace,
  roomStayInterval,
  type ExistingRoomBooking,
  type RoomTypeInventory,
} from './room-availability'
import { roomBookingsFor, roomTypesFor } from './room-booking'
import {
  CLEANING_QUERY_MARGIN_MS,
  checkStayRequest,
  isWholeProperty,
  stayConfigOf,
} from './stay-booking'

/**
 * Whether each bookable place on a page could take a guest's plans.
 *
 * What lets a card in the directory say "Available Sat 3 Oct, 20:00". It is the
 * booking's own check (`checkAvailability`: rules, opening hours, closures and
 * the bookings already made), run for every listing on the page that takes
 * bookings, and it is the same answer the Book form would get if the guest
 * submitted then.
 *
 * # A hint, not a hold
 *
 * The same caveat as /booking/availability: "available" means worth asking,
 * never reserved. Two guests can see the same last table, and the booking
 * itself is what decides. The card never says how many places are left, which
 * would tell a competitor how full a restaurant is.
 *
 * # Two queries for the page, not two per card
 *
 * Bookings and closures for every bookable listing on the page are read at once,
 * over the span that covers all of their intervals, and sorted per listing in
 * memory. A page holds 24 listings, so this is two round trips whatever is on it.
 *
 * Never cached: bookings change by the minute. Never fatal: if the reads fail,
 * the cards show no line at all rather than a wrong one.
 */

export type TripVerdict =
  | { kind: 'free' }
  | { kind: 'full' }
  | { kind: 'closed' }
  | { kind: 'party' }
  | { kind: 'notice' }
  | { kind: 'other' }

/** The check's reason, reduced to what a card can usefully say. */
export function verdictFrom(result: Availability): TripVerdict {
  if (result.ok) return { kind: 'free' }
  switch (result.reason) {
    case 'at-capacity':
    case 'rooms-full':
      return { kind: 'full' }
    case 'rooms-too-small':
      return { kind: 'party' }
    case 'closed':
    case 'closed-period':
      return { kind: 'closed' }
    case 'party-too-large':
    case 'party-too-small':
      return { kind: 'party' }
    case 'too-soon':
      return { kind: 'notice' }
    default:
      return { kind: 'other' }
  }
}

/**
 * The verdict for a hotel with room types (17 November 2026): the hotel's own
 * rules for those dates, then whether one room type has enough rooms left for
 * the party and meets the room filters (all met by the same room type).
 */
export function roomTripVerdict(
  listing: TripListing,
  trip: Trip,
  types: readonly RoomTypeInventory[],
  existing: readonly ExistingRoomBooking[],
  closures: ClosedPeriod[],
  now: Date = new Date(),
): TripVerdict {
  const rules = listing.booking as BookingRules | null | undefined
  const interval = roomStayInterval(trip.date, trip.nights, rules)
  if (!interval) return { kind: 'other' }
  const general = checkRoomRequest({
    rules,
    closures,
    types: [{ id: -1, rooms: 1, sleepsAdults: 50, options: [], active: true }],
    existing: [],
    request: {
      interval,
      guests: trip.party + (trip.children ?? 0),
      lines: [{ roomType: -1, count: 1 }],
    },
    now,
  })
  if (!general.ok) return verdictFrom(general)
  return hotelHasSpace(
    types,
    existing,
    interval,
    // On the Stay search the party is the adults; children come on top.
    { guests: trip.party + (trip.children ?? 0), adults: trip.party, rooms: trip.rooms ?? 1 },
    {
      breakfast: trip.breakfast,
      freeCancellation: trip.freeCancellation,
      view: trip.view ?? null,
    },
  )
    ? { kind: 'free' }
    : { kind: 'full' }
}

/** The fields of a listing the check reads. Every ListingSummary has them. */
export interface TripListing {
  id: number
  booking?: unknown
  openingHours?: unknown
  /** A getaway is checked as a whole-property stay (Task 6). */
  subcategories?: unknown
  stay?: unknown
  /** A restaurant's seating areas (Task 8): free while any area is. */
  seatingAreas?: unknown
  /** A nightlife venue's table types and event nights, read by tripVerdicts when a date is searched. */
  nightlife?: unknown
  visit?: unknown
}

const kindsOf = (listing: TripListing): string[] =>
  Array.isArray(listing.subcategories) ? (listing.subcategories as string[]) : []

/**
 * What a nightlife venue adds to a table's rules (23 December 2026): a night
 * the owner marked closed, and a party no table type seats. The package, the
 * extra and the house rules are the guest's choices on the form, so a card
 * never asks about them. Null when nothing stands in the way.
 */
function nightlifeRefusal(listing: TripListing, start: Date, party: number): TripVerdict | null {
  if (eventNightFor(eventNightsOf(listing), nightOf(start))?.closed) return { kind: 'closed' }
  const tables = nightlifeConfigOf(listing).tableTypes ?? []
  const seated = tables.some(
    (table) => party >= (table.minSeats ?? 1) && party <= (table.maxSeats ?? Infinity),
  )
  return tables.length > 0 && !seated ? { kind: 'party' } : null
}

/**
 * The interval the plan asks of this listing: a guest house's stay runs from
 * its check-in for the planned nights (lib/stay-booking), anything else is
 * what the Book form would send.
 */
function intervalFor(
  listing: TripListing,
  trip: Trip,
  rules: BookingRules | null | undefined,
  now: Date,
): { start: Date; end: Date } | null {
  if (isWholeProperty(listing)) return roomStayInterval(trip.date, trip.nights, rules)
  return tripInterval(trip, rules, now)
}

/**
 * The verdict for one listing, from what was read for it. Pure, so the whole
 * decision is testable without a database.
 */
export function tripVerdictFor(
  listing: TripListing,
  trip: Trip,
  existing: ExistingBooking[],
  closures: ClosedPeriod[],
  now: Date = new Date(),
): TripVerdict | null {
  const rules = listing.booking as BookingRules | null | undefined
  if (!resolveRules(rules).enabled) return null

  const interval = intervalFor(listing, trip, rules, now)
  if (!interval) return { kind: 'other' }

  if (isWholeProperty(listing)) {
    return verdictFrom(
      checkStayRequest({
        rules,
        closures,
        existing,
        stay: stayConfigOf(listing),
        // On the Stay search the party is the adults; children come on top.
        request: { interval, adults: trip.party, children: trip.children ?? 0 },
        now,
      }),
    )
  }

  /*
   * A restaurant (Task 4, 4 December 2026): no capacity, so never "full" -
   * the same answer the booking service gives (lib/restaurant-booking). Any
   * seating area will do for a card, so none is asked for. A nightlife venue
   * books by the same rules (lib/nightlife-booking) plus its own, since 23
   * December 2026; before, one booking made the whole venue read "full".
   */
  const kinds = kindsOf(listing)
  const nightlife = isNightlifeListing(kinds)
  if (nightlife || isRestaurantListing(kinds)) {
    const verdict = verdictFrom(
      checkRestaurantRequest({
        rules,
        hours: listing.openingHours as OpeningHour[] | null | undefined,
        closures,
        areas: [],
        area: null,
        now,
        start: interval.start,
        partySize: trip.party + (trip.children ?? 0),
        mode: (rules as { durationMode?: DurationMode | null } | null | undefined)?.durationMode,
      }),
    )
    if (!nightlife || verdict.kind !== 'free') return verdict
    return nightlifeRefusal(listing, interval.start, trip.party + (trip.children ?? 0)) ?? verdict
  }

  const check = {
    rules,
    hours: listing.openingHours as OpeningHour[] | null | undefined,
    closures,
    existing,
    request: {
      interval: { start: interval.start, end: interval.end },
      partySize: trip.party + (trip.children ?? 0),
    },
    now,
  }
  const areas = seatingAreasOf(listing as never)
  return verdictFrom(
    areas.length > 0 ? anyAreaVerdict({ ...check, areas }) : checkAvailability(check),
  )
}

const idOf = (value: unknown): number | null => {
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  const n = Number(id)
  return Number.isFinite(n) ? n : null
}

export async function tripVerdicts(
  listings: TripListing[],
  trip: Trip | null,
): Promise<Map<number, TripVerdict>> {
  const verdicts = new Map<number, TripVerdict>()
  if (!trip) return verdicts

  const now = new Date()
  const bookable = listings.flatMap((listing) => {
    const rules = listing.booking as BookingRules | null | undefined
    if (!resolveRules(rules).enabled) return []
    const interval = intervalFor(listing, trip, rules, now)
    return interval ? [{ listing, interval }] : []
  })
  if (bookable.length === 0) return verdicts

  const ids = bookable.map((entry) => entry.listing.id)
  const nightlifeIds = bookable
    .filter(({ listing }) => isNightlifeListing(kindsOf(listing)))
    .map(({ listing }) => listing.id)
  const from = new Date(Math.min(...bookable.map((entry) => entry.interval.start.getTime())))
  const to = new Date(Math.max(...bookable.map((entry) => entry.interval.end.getTime())))

  try {
    const payload = await getPayload({ config })

    // Read with access overridden, as the booking's own check does: a guest
    // cannot read bookings or closures, and only verdicts leave this function.
    const [bookings, closed, venues] = await Promise.all([
      payload.find({
        collection: 'bookings',
        depth: 0,
        pagination: false,
        limit: 2000,
        overrideAccess: true,
        select: { business: true, start: true, end: true, status: true, area: true },
        where: {
          and: [
            { business: { in: ids } },
            { status: { in: [...OCCUPYING_STATUSES] } },
            // Wider, for guest houses' cleaning nights (lib/stay-booking).
            {
              start: { less_than: new Date(to.getTime() + CLEANING_QUERY_MARGIN_MS).toISOString() },
            },
            {
              end: {
                greater_than: new Date(from.getTime() - CLEANING_QUERY_MARGIN_MS).toISOString(),
              },
            },
          ],
        },
      }),
      payload.find({
        collection: 'closures',
        depth: 0,
        pagination: false,
        limit: 500,
        overrideAccess: true,
        select: { business: true, startsOn: true, endsOn: true },
        where: {
          and: [
            { business: { in: ids } },
            // `endsOn` is inclusive; a stay can run past the plan's first day.
            { endsOn: { greater_than_equal: trip.date } },
            { startsOn: { less_than_equal: addDays(trip.date, trip.nights + 1) } },
          ],
        },
      }),
      // Not on the cards' own read: only a searched date needs these.
      nightlifeIds.length > 0
        ? payload.find({
            collection: 'businesses',
            depth: 0,
            pagination: false,
            limit: nightlifeIds.length,
            overrideAccess: true,
            select: { nightlife: { tableTypes: true }, visit: { eventNights: true } },
            where: { id: { in: nightlifeIds } },
          })
        : null,
    ])
    const venueBy = new Map((venues?.docs ?? []).map((doc) => [Number(doc.id), doc]))

    const existingBy = new Map<number, ExistingBooking[]>()
    for (const doc of bookings.docs) {
      const business = idOf((doc as { business?: unknown }).business)
      const start = new Date(String((doc as { start?: unknown }).start))
      const end = new Date(String((doc as { end?: unknown }).end))
      if (business === null || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        continue
      }
      const list = existingBy.get(business) ?? []
      list.push({
        start,
        end,
        status: (doc as { status: BookingStatus }).status,
        area: ((doc as { area?: unknown }).area as string | null | undefined) ?? null,
      })
      existingBy.set(business, list)
    }

    const closuresBy = new Map<number, ClosedPeriod[]>()
    for (const doc of closed.docs) {
      const business = idOf((doc as { business?: unknown }).business)
      if (business === null) continue
      const list = closuresBy.get(business) ?? []
      list.push({
        startsOn: String((doc as { startsOn?: unknown }).startsOn ?? ''),
        endsOn: String((doc as { endsOn?: unknown }).endsOn ?? ''),
      })
      closuresBy.set(business, list)
    }

    // Hotels with room types are answered from their rooms. A guest house
    // never is, even if it still has room types from before Task 6.
    const typesBy = await roomTypesFor(
      payload,
      bookable.filter(({ listing }) => !isWholeProperty(listing)).map(({ listing }) => listing.id),
    )
    const hotelIds = [...typesBy.keys()]
    const roomBookingsBy = hotelIds.length
      ? await roomBookingsFor(payload, hotelIds, from, new Date(to.getTime() + 31 * 86_400_000))
      : new Map<number, ExistingRoomBooking[]>()

    for (const { listing } of bookable) {
      const types = typesBy.get(listing.id)
      if (types && types.length > 0) {
        verdicts.set(
          listing.id,
          roomTripVerdict(
            listing,
            trip,
            types,
            roomBookingsBy.get(listing.id) ?? [],
            closuresBy.get(listing.id) ?? [],
            now,
          ),
        )
        continue
      }
      const venue = venueBy.get(listing.id)
      const verdict = tripVerdictFor(
        venue ? { ...listing, nightlife: venue.nightlife, visit: venue.visit } : listing,
        trip,
        existingBy.get(listing.id) ?? [],
        closuresBy.get(listing.id) ?? [],
        now,
      )
      if (verdict) verdicts.set(listing.id, verdict)
    }
  } catch {
    verdicts.clear()
  }

  return verdicts
}
