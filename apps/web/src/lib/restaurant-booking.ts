// By module, not the whole package: the booking forms load this in the browser.
import {
  lastBookingOf,
  lastBookingStart,
  restaurantInterval,
  type DurationMode,
} from '@vardenia/core/restaurant-booking'
import { resolveSeatingArea, type SeatingArea } from '@vardenia/core/seating'
import {
  isCalendarDay,
  resolveRules,
  type BookingRules,
  type ClosedPeriod,
  type UnavailableReason,
} from './availability'
import { addDays, beirutDate, beirutInstant } from './beirut'
import { DAY_ORDER, sessionsOn, type DayKey, type OpeningHour } from './hours'

/**
 * A table request at a restaurant (Task 4, 4 December 2026): no capacity, the
 * owner decides.
 *
 * A restaurant no longer counts tables. Every request that passes the rules
 * below is written, pending unless the listing confirms on the spot (the
 * admin-only `autoConfirm`), and the owner accepts or declines it. So this
 * check never answers 'at-capacity', and it reads no other booking.
 *
 * What it applies, in the order checkAvailability uses (most general first):
 * bookings switched on, a usable start, not in the past, the lead time, the
 * furthest day ahead, the party size, a closed date, the opening sessions,
 * then the seating area when the listing has areas. Duration limits are not
 * applied: the end is not the guest's choice but the listing's rule (two
 * hours, or until the session closes), so "too short" would only ever refuse
 * an 'open' booking made just before closing.
 *
 * # What it returns
 *
 * `RestaurantAvailability`: on success `{ ok: true, interval }`, the times
 * the booking holds, worked out by core `restaurantInterval`. The caller
 * stores that `end`; it never takes one from the client. A refusal is the
 * same shape as `Availability`, so the union can be used wherever an
 * `Availability` is expected.
 *
 * # Hours
 *
 * Absent or empty hours mean "not known", taken at the listing's word as
 * checkAvailability does: the booking is accepted and holds two hours (an
 * 'open' booking has no known close, so it holds two hours as well). With
 * hours, the start must fall inside a session (opens <= start < closes), no
 * later than the listing's last booking before closing (22 December 2026), and
 * a session that runs past midnight is yesterday's: Sunday 20:00-02:00 takes
 * a booking at 00:30 on Monday.
 */

export type RestaurantAvailability =
  | { ok: true; interval: { start: Date; end: Date } }
  | { ok: false; reason: UnavailableReason; detail?: Record<string, number> }

export interface RestaurantRequestCheck {
  rules:
    | (BookingRules & { durationMode?: DurationMode | null; lastBookingMinutes?: unknown })
    | null
    | undefined
  hours: OpeningHour[] | null | undefined
  closures?: ClosedPeriod[] | null
  areas: readonly SeatingArea[]
  area: string | null | undefined
  now?: Date
  start: Date
  partySize: number
  mode: DurationMode | null | undefined
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000

/** "HH:MM" from minutes since midnight. */
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** The weekday of a Beirut calendar day "YYYY-MM-DD". */
function weekdayOf(date: string): DayKey {
  // getUTCDay: 0 is Sunday; DAY_ORDER starts on Monday.
  const index = new Date(`${date}T12:00:00Z`).getUTCDay()
  return DAY_ORDER[(index + 6) % 7]!
}

/**
 * The opening sessions that could hold a booking starting at `start`, as real
 * instants: every session of the start's Beirut day, and yesterday's sessions
 * that run past midnight. Tomorrow's too, only to tell whether the place
 * really closes (core restaurantInterval). A session whose close is not after its opening
 * (20:00-02:00, or 09:00-09:00) closes on the next day, as lib/hours reads it.
 */
export function restaurantSessionsAround(
  hours: OpeningHour[] | null | undefined,
  start: Date,
): { opens: Date; closes: Date }[] {
  const today = beirutDate(start)
  const yesterday = addDays(today, -1)
  const out: { opens: Date; closes: Date }[] = []

  const add = (date: string, opens: number, closes: number) => {
    const from = beirutInstant(date, clock(opens))
    const to = beirutInstant(closes > opens ? date : addDays(date, 1), clock(closes))
    if (from && to) out.push({ opens: from, closes: to })
  }

  for (const { opens, closes } of sessionsOn(hours, weekdayOf(yesterday))) {
    if (closes <= opens) add(yesterday, opens, closes)
  }
  for (const day of [today, addDays(today, 1)]) {
    for (const { opens, closes } of sessionsOn(hours, weekdayOf(day))) add(day, opens, closes)
  }
  return out
}

/**
 * The time a restaurant booking holds, or null when `start` is outside every
 * session of a listing that has hours. A listing without hours: two hours,
 * whatever its `durationMode` - in 'open' mode there is no session close to
 * hold the table until, so it holds the default two hours (accepted by the
 * controller, Task 4a).
 */
export function restaurantBookingInterval(
  hours: OpeningHour[] | null | undefined,
  start: Date,
  mode: DurationMode | null | undefined,
): { start: Date; end: Date } | null {
  if (Number.isNaN(start.getTime())) return null
  if (!Array.isArray(hours) || hours.length === 0) {
    return { start: new Date(start.getTime()), end: new Date(start.getTime() + TWO_HOURS_MS) }
  }
  return restaurantInterval({ start, sessions: restaurantSessionsAround(hours, start), mode })
}

/**
 * The last start taken in the session `start` falls in, for a listing with
 * hours; null when there are none or the place is closed then.
 */
export function lastRestaurantStart(
  hours: OpeningHour[] | null | undefined,
  start: Date,
  lastBooking: unknown,
): Date | null {
  if (Number.isNaN(start.getTime()) || !Array.isArray(hours) || hours.length === 0) return null
  return lastBookingStart({
    start,
    sessions: restaurantSessionsAround(hours, start),
    lastBookingMinutes: lastBookingOf(lastBooking),
  })
}

export function checkRestaurantRequest({
  rules,
  hours,
  closures,
  areas,
  area,
  now = new Date(),
  start,
  partySize,
  mode,
}: RestaurantRequestCheck): RestaurantAvailability {
  const config = resolveRules(rules)

  if (!config.enabled) return { ok: false, reason: 'bookings-disabled' }

  if (!(start instanceof Date) || Number.isNaN(start.getTime())) {
    return { ok: false, reason: 'invalid-interval' }
  }

  if (start.getTime() < now.getTime()) return { ok: false, reason: 'in-the-past' }

  const noticeMinutes = (start.getTime() - now.getTime()) / 60_000
  if (noticeMinutes < config.leadTimeMinutes) {
    return { ok: false, reason: 'too-soon', detail: { requiredMinutes: config.leadTimeMinutes } }
  }

  const daysAhead = (start.getTime() - now.getTime()) / 86_400_000
  if (daysAhead > config.maxAdvanceDays) {
    return { ok: false, reason: 'too-far-ahead', detail: { maxDays: config.maxAdvanceDays } }
  }

  const party = Math.floor(partySize)
  if (!Number.isFinite(party) || party < config.minPartySize) {
    return { ok: false, reason: 'party-too-small', detail: { minPartySize: config.minPartySize } }
  }
  if (party > config.maxPartySize) {
    return { ok: false, reason: 'party-too-large', detail: { maxPartySize: config.maxPartySize } }
  }

  /*
   * A closed date, on the Beirut day the booking starts: a restaurant booking
   * is never longer than a day, so that is the one day it holds (the same
   * answer availability's occupiedDays gives for it).
   */
  const day = beirutDate(start)
  const shut = (closures ?? []).some(
    (period) =>
      isCalendarDay(period.startsOn) &&
      isCalendarDay(period.endsOn) &&
      period.startsOn <= day &&
      period.endsOn >= day,
  )
  if (shut) return { ok: false, reason: 'closed-period' }

  const interval = restaurantBookingInterval(hours, start, mode)
  if (!interval) return { ok: false, reason: 'closed' }

  const last = lastRestaurantStart(hours, start, rules?.lastBookingMinutes)
  if (last && start.getTime() > last.getTime()) {
    return { ok: false, reason: 'after-last-booking', detail: { lastStart: last.getTime() } }
  }

  const seated = resolveSeatingArea(areas, area)
  if (!seated.ok) return { ok: false, reason: seated.reason }

  return { ok: true, interval }
}
