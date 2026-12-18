import { hasUsableHours, type OpeningHour } from './hours'
import { isRestaurantListing } from '@vardenia/core/restaurant-booking'

/**
 * Booking needs opening hours (restaurant booking final review, D2).
 *
 * A restaurant books against its opening sessions (lib/restaurant-booking), so
 * one with booking on and no usable hours takes no booking at all, or the
 * wrong one. The owner's form already says so; this is the same rule for the
 * server, shared by the owner's guard (hooks/guardPartnerListingWrite) and the
 * collection hook every other save passes (hooks/guardBookingHours).
 *
 * Judged on the listing after the save: the stored document merged with the
 * body (a PATCH may send hours and `booking.enabled` together). True - refuse -
 * only when the save switches booking on (stored not on, on after) or takes
 * usable hours away while it stays on, and no usable hours remain. So a legacy
 * row already on with no hours is not stuck: any other edit passes, including
 * the admin form sending the whole document back unchanged.
 *
 * Restaurants only, the same predicate as the owner's form. Hotels and guest
 * houses book nights.
 *
 * "Usable" is lib/hours hasUsableHours: a session the booking path can read,
 * so a week whose only session closes at 24:00 has none.
 */
export function bookingNeedsHours({
  subcategories,
  stored,
  data,
}: {
  /** The listing's kinds after the save. */
  subcategories: readonly (string | null | undefined)[]
  /** The listing as saved; empty on create. */
  stored: Record<string, unknown> | null | undefined
  /** The body of the save. */
  data: Record<string, unknown>
}): boolean {
  if (!isRestaurantListing(subcategories)) return false
  const saved = stored ?? {}
  const storedBooking = isRecord(saved.booking) ? saved.booking : {}
  const sentBooking = isRecord(data.booking) ? data.booking : null

  const wasOn = storedBooking.enabled === true
  const onAfter =
    sentBooking && Object.hasOwn(sentBooking, 'enabled') ? sentBooking.enabled === true : wasOn
  if (!onAfter) return false

  const storedHours = saved.openingHours as OpeningHour[] | null | undefined
  const hoursAfter = (Object.hasOwn(data, 'openingHours') ? data.openingHours : storedHours) as
    OpeningHour[] | null | undefined
  if (hasUsableHours(hoursAfter)) return false

  return !wasOn || hasUsableHours(storedHours)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The refusal, said the same way to an owner and to staff. */
export const BOOKING_NEEDS_HOURS_MESSAGE =
  '"booking.enabled" needs opening hours: add at least one open session (opening and closing time) before switching booking on, or switch booking off before removing them. A closing time of midnight is written 00:00, not 24:00.'
