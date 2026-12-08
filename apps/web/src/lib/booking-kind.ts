import { isRestaurantListing } from '@vardenia/core'
import { beirutDate } from './beirut'
import { restaurantOnly } from './partner-tabs'

/**
 * What kind of booking a row is, for how it is shown (restaurant booking final
 * review, 4 December 2026).
 *
 * A restaurant table has no end the owner plans by (PRD §7): the time is held
 * by the listing's own rule, and an 'open' table that runs past midnight read
 * as "until Saturday, 1 night". Hotels and guest houses keep their stay line.
 */

interface BookingRow {
  start?: string | null
  end?: string | null
  /** The duration tag the booking service stamps on every restaurant booking. */
  durationMode?: string | null
  /** The listing, populated (an object with subcategories) or an id. */
  business?: unknown
  availabilityToday?: string | null
}

const subcategoriesOf = (business: unknown): string[] => {
  const raw = (business as { subcategories?: unknown } | null | undefined)?.subcategories
  return typeof business === 'object' && Array.isArray(raw) ? (raw as string[]) : []
}

/**
 * A table at a restaurant: any booking carrying a duration tag (only the
 * restaurant path sets one), or an untagged one (made by staff) at a listing
 * that is a restaurant and nothing with rooms or a whole-property stay. A
 * hotel also filed as a restaurant books rooms as a hotel, so its untagged
 * bookings stay stays.
 */
export function isRestaurantBooking(row: BookingRow): boolean {
  if (row.durationMode) return true
  return restaurantOnly(subcategoriesOf(row.business))
}

/**
 * Nights to print on the owner's card: the Beirut days between start and end,
 * 0 for a booking on one day and always 0 for a restaurant table.
 */
export function ownerStayNights(row: BookingRow): number {
  if (isRestaurantBooking(row)) return 0
  const firstDay = beirutDate(new Date(String(row.start)))
  const lastDay = beirutDate(new Date(String(row.end)))
  return lastDay > firstDay
    ? Math.round(
        (Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${firstDay}T00:00:00Z`)) / 86_400_000,
      )
    : 0
}

/**
 * A restaurant's "what we can offer today", for the guest's My bookings: at a
 * restaurant only (core isRestaurantListing), the same gate as the email
 * (hooks/notifyBookingStatus). Null when there is nothing to show.
 */
export function offerTodayFor(row: BookingRow): string | null {
  const text = String(row.availabilityToday ?? '').trim()
  if (!text) return null
  return isRestaurantListing(subcategoriesOf(row.business)) ? text : null
}
