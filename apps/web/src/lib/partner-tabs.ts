import { canHaveRoomTypes, isRestaurantListing } from '@vardenia/core'

/**
 * Which dashboard tabs a partner sees (restaurant booking, 4 December 2026).
 *
 * The Bookings and Statements tabs are hidden for an owner whose every listing
 * is a restaurant and none of them has booking switched on (9 December 2026):
 * such an owner has no reservation book to read and no commission to be billed.
 * Guest houses follow the same rule since 10 December 2026: an owner whose
 * every listing is a restaurant or a guest house, none with booking on, sees
 * neither tab. Hotels are unchanged, and so is an owner with a hotel among their
 * listings, because it still has bookings. When the admin switches booking on,
 * both tabs come back.
 */
export interface TabListing {
  /** A restaurant and nothing with rooms or a whole-property stay: see restaurantOnly. */
  restaurant: boolean
  /** A guest house booked whole (core isWholePropertyStay), 10 December 2026. */
  guestHouse?: boolean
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
 * The booking tabs to show. An owner whose every listing is a restaurant or a
 * guest house with booking off (the admin's switch) has neither tab, open bookings or not: the
 * team handles those, and any statement, from the admin. Everyone else sees
 * both.
 */
export function bookingTabs(listings: readonly TabListing[]): {
  bookings: boolean
  statements: boolean
} {
  const hidden =
    listings.length > 0 &&
    listings.every((l) => l.restaurant || l.guestHouse === true) &&
    !listings.some((l) => l.bookingEnabled)
  return { bookings: !hidden, statements: !hidden }
}
