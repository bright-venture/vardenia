import type { BookingStatus } from './booking'
import { isNightlifeListing } from './nightlife'
import { canHaveSeatingAreas } from './seating'
import { isWholePropertyStay } from './taxonomy'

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
 * that may have seating areas (core/seating).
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
 * How long before closing the last booking may start, in minutes (22 December
 * 2026). The owner picks one; an unset value means an hour.
 */
export const LAST_BOOKING_CHOICES = Object.freeze([30, 60, 90, 120] as const)
export type LastBookingMinutes = (typeof LAST_BOOKING_CHOICES)[number]
export const DEFAULT_LAST_BOOKING_MINUTES: LastBookingMinutes = 60

/** The stored choice (text in the database) as minutes; anything else is the default. */
export function lastBookingOf(value: unknown): LastBookingMinutes {
  const minutes = typeof value === 'string' && value !== '' ? Number(value) : value
  return LAST_BOOKING_CHOICES.find((choice) => choice === minutes) ?? DEFAULT_LAST_BOOKING_MINUTES
}

type Session = { opens: Date; closes: Date }

/** The session `start` falls in (opens <= start < closes), or undefined. */
const sessionAt = (sessions: readonly Session[], t: number) =>
  sessions.find((s) => s.opens.getTime() <= t && t < s.closes.getTime())

/**
 * When the place really closes after `session`: the next session may carry
 * straight on (open around the clock, or two rows that touch). A gap of a
 * minute or less, as in 00:00-23:59, is no closing.
 */
function realClose(sessions: readonly Session[], session: Session): number {
  let close = session.closes.getTime()
  for (;;) {
    const next = sessions.find(
      (s) => s.opens.getTime() <= close + 60_000 && s.closes.getTime() > close,
    )
    if (!next) return close
    close = next.closes.getTime()
  }
}

/**
 * The latest start taken in the session `start` falls in: closing time minus
 * `lastBookingMinutes`, never before the session opens. Null outside every
 * session.
 */
export function lastBookingStart(args: {
  start: Date
  sessions: readonly Session[]
  lastBookingMinutes: number
}): Date | null {
  const session = sessionAt(args.sessions, args.start.getTime())
  if (!session) return null
  const last = realClose(args.sessions, session) - args.lastBookingMinutes * 60_000
  return new Date(Math.max(last, session.opens.getTime()))
}

/**
 * The time a restaurant booking holds. `sessions` are the opening sessions as
 * real instants (a session crossing midnight arrives with `closes` on the next
 * day). Null when `start` is not inside one (opens <= start < closes). Two
 * hours stop at closing time: a table is never held in a closed place.
 * Pure: no clock.
 */
export function restaurantInterval(args: {
  start: Date
  sessions: { opens: Date; closes: Date }[]
  mode: DurationMode | null | undefined
}): { start: Date; end: Date } | null {
  const { start, sessions, mode } = args
  const t = start.getTime()
  const session = sessionAt(sessions, t)
  if (!session) return null
  const end =
    mode === 'open'
      ? new Date(session.closes.getTime())
      : new Date(Math.min(t + TWO_HOURS_MS, realClose(sessions, session)))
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
 * hotel or a guest house (isServiceListing) or a nightlife venue (23 December
 * 2026: its page stated the notice before anything applied it), null for
 * anything else. Read
 * live, never stored on the booking. Every booking at such a listing is
 * bound by it: tables, room lines and whole-property stays alike.
 */
export function cancelNoticeFor(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  noticeHours: unknown
}): number | null {
  if (!isServiceListing(args.subcategories) && !isNightlifeListing(args.subcategories)) return null
  return noticeOf(args.noticeHours)
}

/**
 * How the notice is worded to the guest: 'restaurant' ("please call the
 * restaurant") for a table, 'venue' ("please call the venue") for a table at
 * a nightlife venue (23 December 2026), 'stay' ("before check-in ... contact
 * the property") for a room booking or a stay.
 */
export type CancelNoticeWording = 'restaurant' | 'venue' | 'stay'

export function cancelNoticeWording(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  roomBooking?: boolean
}): CancelNoticeWording {
  if (args.roomBooking) return 'stay'
  if (isRestaurantListing(args.subcategories ?? [])) return 'restaurant'
  return isNightlifeListing(args.subcategories) ? 'venue' : 'stay'
}

/**
 * A table at a restaurant or a nightlife venue, as opposed to a room or a stay:
 * the bookings whose cancelling closes at the start for both sides (23 December
 * 2026, nightlife first, restaurants the same day).
 */
export function isTableBooking(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  roomBooking?: boolean
}): boolean {
  if (args.roomBooking || isWholePropertyStay(args.subcategories)) return false
  return isRestaurantListing(args.subcategories ?? []) || isNightlifeListing(args.subcategories)
}

export interface OwnerVisitMoves {
  mayCancel: boolean
  mayMarkNoShow: boolean
}

/**
 * What a venue may still say about a booking it accepted (23 December 2026).
 *
 * Until the start it may call the booking off. From the start the guest may be
 * sitting there, so cancelling is no longer a true thing to say: it would tell
 * a guest who came that they were cancelled, and leave the visit unbilled. What
 * is left is the bill, or that nobody came, which opens at the start too (the
 * owner's decision) so an empty table is freed the same evening.
 *
 * Tables only (isTableBooking): null for a stay and any other listing, which
 * keep the general rule (availableActions). Staff are never limited.
 */
export function ownerVisitMoves(
  args: {
    subcategories: readonly (string | null | undefined)[] | null | undefined
    roomBooking?: boolean
    start: Date
  },
  now: Date,
): OwnerVisitMoves | null {
  if (!isTableBooking(args)) return null
  const start = args.start.getTime()
  if (!Number.isFinite(start)) return null
  const started = now.getTime() >= start
  return { mayCancel: !started, mayMarkNoShow: started }
}

/**
 * Whether a guest's cancel closes when the booking starts even though the venue
 * set no notice: a table, like the venue's own cancel (ownerVisitMoves).
 * Elsewhere no notice still means the end.
 */
export function cancelClosesAtStart(args: {
  subcategories: readonly (string | null | undefined)[] | null | undefined
  roomBooking?: boolean
}): boolean {
  return isTableBooking(args)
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
 *    until the end, as before, or until the start where `closesAtStart`
 *    (cancelClosesAtStart).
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
  closesAtStart?: boolean
  now: Date
}): boolean {
  const { status, start, end, now } = args
  if (status !== 'pending' && status !== 'confirmed') return false
  const t = now.getTime()
  const ends = end.getTime()
  if (!Number.isFinite(t) || !Number.isFinite(ends) || t >= ends) return false
  if (status === 'pending') return true
  const deadline = cancelDeadline(start, args.noticeHours) ?? (args.closesAtStart ? start : null)
  if (deadline === null) return true
  const cutoff = deadline.getTime()
  return Number.isFinite(cutoff) && t < cutoff
}
