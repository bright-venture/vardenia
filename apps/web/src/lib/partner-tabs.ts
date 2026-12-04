import type { Where } from 'payload'
import { canHaveRoomTypes, isRestaurantListing } from '@vardenia/core'

/**
 * Which dashboard tabs a partner sees (restaurant booking, 4 December 2026).
 *
 * The Bookings and Statements tabs are hidden only for an owner whose every
 * listing is a restaurant and none of them has booking switched on: such an
 * owner has no reservation book to read and nothing to be billed for, and the
 * tabs would be two empty pages. Hotels and guest houses are unchanged, and so
 * is an owner who mixes kinds, because the other kind still has bookings.
 *
 * Statements are hidden even when old ones exist. Bookings stays while a request
 * is pending or a confirmed booking is not yet marked completed or no-show
 * (see bookingTabs); switching booking on brings both back.
 */
export interface TabListing {
  /** A restaurant and nothing with rooms or a whole-property stay: see restaurantOnly. */
  restaurant: boolean
  /** The listing's `booking.enabled`. */
  bookingEnabled: boolean
}

/**
 * Whether a listing counts as a restaurant for the tabs: it may have seating
 * areas AND has no rooms. A hotel also filed as a restaurant (rooms booked as
 * well as tables) and a guest house also filed as a restaurant (booked whole)
 * are not restaurant-only, so they keep today's tabs.
 */
export function restaurantOnly(subcategories: readonly (string | null | undefined)[]): boolean {
  return isRestaurantListing(subcategories) && !canHaveRoomTypes(subcategories)
}

/**
 * The bookings that still need the owner (final review, D1): a request waiting
 * for an answer, and a confirmed booking - upcoming, or over but not yet
 * marked completed or no-show (a confirmed booking is by definition neither).
 * Counted by lib/session ownerOpenBookingCount under the owner's own access.
 */
export function openBookingsWhere(): Where {
  return { status: { in: ['pending', 'confirmed'] } }
}

/**
 * The booking tabs to show. Turning booking off stops new requests only: a
 * restaurant-only owner keeps Bookings while any booking is still open
 * (openBookingsWhere), so a request can be answered and a confirmed table
 * marked completed or no-show. Statements stay hidden for them regardless.
 */
export function bookingTabs(
  listings: readonly TabListing[],
  open: number,
): { bookings: boolean; statements: boolean } {
  if (listings.length === 0) return { bookings: true, statements: true }
  const hidden = listings.every((l) => l.restaurant) && !listings.some((l) => l.bookingEnabled)
  if (!hidden) return { bookings: true, statements: true }
  return { bookings: open > 0, statements: false }
}
