import type { BookingStatus } from './booking'
import { canHaveSeatingAreas } from './seating'

/**
 * Restaurant booking (4 December 2026).
 *
 * The booking settings an owner may change themselves: switching booking on
 * or off and how long a table is held (restaurants only), and the
 * cancellation notice (restaurants, hotels and guest houses, Task 12b).
 * Owners set them from the partner dashboard (core
 * PARTNER_EDITABLE_BOOKING_KEYS, enforced by apps/web
 * hooks/guardPartnerListingWrite).
 */

/**
 * Whether a listing is a restaurant for booking purposes: the same listings
 * that may have seating areas (core/seating). A guest house also filed as a
 * restaurant is booked whole, so it is not one.
 */
export function isRestaurantListing(
  subcategories: readonly (string | null | undefined)[],
): boolean {
  return canHaveSeatingAreas(subcategories)
}

/**
 * How long a table is held: two hours, or until the session closes ('open').
 * Set per listing by the owner; an unset value means two hours.
 */
export type DurationMode = '2h' | 'open'

const TWO_HOURS_MS = 2 * 60 * 60 * 1000

/**
 * The time a restaurant booking holds. `sessions` are the opening sessions as
 * real instants (a session crossing midnight arrives with `closes` on the next
 * day). Null when `start` is not inside one (opens <= start < closes).
 * Pure: no clock.
 */
export function restaurantInterval(args: {
  start: Date
  sessions: { opens: Date; closes: Date }[]
  mode: DurationMode | null | undefined
}): { start: Date; end: Date } | null {
  const { start, sessions, mode } = args
  const t = start.getTime()
  const session = sessions.find((s) => s.opens.getTime() <= t && t < s.closes.getTime())
  if (!session) return null
  const end = mode === 'open' ? new Date(session.closes.getTime()) : new Date(t + TWO_HOURS_MS)
  return { start: new Date(t), end }
}

const HOUR_MS = 60 * 60 * 1000

/** A usable notice in hours, or null: empty, 0, negative or unreadable is none. */
export function noticeOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const hours = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(hours) && hours > 0 ? hours : null
}

/**
 * The three services Vardenia runs today (Task 12b, lead decision, 4 December
 * 2026): restaurants, hotels and guest houses. The cancellation notice and
 * the closed dates on the listing page apply to these; every other kind of
 * place (tours, activities, drivers...) stays exactly as before.
 */
export const SERVICE_SUBCATEGORIES = Object.freeze(['restaurants', 'hotels', 'getaways'] as const)

/** Whether a listing is filed under one of SERVICE_SUBCATEGORIES. */
export function isServiceListing(
  subcategories: readonly (string | null | undefined)[] | null | undefined,
): boolean {
  return (subcategories ?? []).some(
    (slug) => !!slug && (SERVICE_SUBCATEGORIES as readonly string[]).includes(slug),
  )
}

/**
 * The cancellation notice that applies to a booking (Task 7, B10; Task 12b):
 * the listing's current `booking.cancellationNoticeHours` for a restaurant, a
 * hotel or a guest house (isServiceListing), null for anything else. Read
 * live, never stored on the booking. Every booking at such a listing is
 * bound by it: tables, room lines and whole-property stays alike.
 */
export function cancelNoticeFor(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  noticeHours: unknown
}): number | null {
  if (!isServiceListing(args.subcategories)) return null
  return noticeOf(args.noticeHours)
}

/**
 * How the notice is worded to the guest: 'restaurant' ("please call the
 * restaurant") for a table, 'stay' ("before check-in ... contact the
 * property") for a room booking or a stay. A table at a hotel also filed as a
 * restaurant is a restaurant booking; its room booking is a stay.
 */
export type CancelNoticeWording = 'restaurant' | 'stay'

export function cancelNoticeWording(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  roomBooking?: boolean
}): CancelNoticeWording {
  return !args.roomBooking && isRestaurantListing(args.subcategories ?? []) ? 'restaurant' : 'stay'
}

/** The last instant a guest may cancel an accepted booking; null without a notice. */
export function cancelDeadline(start: Date, noticeHours: number | null | undefined): Date | null {
  const notice = noticeOf(noticeHours)
  if (notice === null) return null
  return new Date(start.getTime() - notice * HOUR_MS)
}

/**
 * Whether a guest may still cancel their own booking (Task 7, B10).
 *
 *  - Pending: until the booking ends, as before. The notice is about
 *    accepted bookings only.
 *  - Confirmed: before `start - noticeHours` (strictly), counted from the
 *    start even when the owner accepted late. Without a notice (null, 0),
 *    until the end, as before.
 *  - Anything else: never.
 *
 * The caller passes the listing's notice (cancelNoticeFor);
 * owners and staff are never asked. Pure: the clock is `now`. An unreadable
 * time refuses rather than allows.
 */
export function customerMayCancel(args: {
  status: BookingStatus
  start: Date
  end: Date
  noticeHours: number | null | undefined
  now: Date
}): boolean {
  const { status, start, end, now } = args
  if (status !== 'pending' && status !== 'confirmed') return false
  const t = now.getTime()
  const ends = end.getTime()
  if (!Number.isFinite(t) || !Number.isFinite(ends) || t >= ends) return false
  if (status === 'pending') return true
  const deadline = cancelDeadline(start, args.noticeHours)
  if (deadline === null) return true
  const cutoff = deadline.getTime()
  return Number.isFinite(cutoff) && t < cutoff
}
