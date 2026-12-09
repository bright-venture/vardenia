import { canHaveRoomTypes, isRestaurantListing } from '@vardenia/core'

/**
 * Which dashboard tabs a partner sees (restaurant booking, 4 December 2026).
 *
 * The Bookings tab is hidden for an owner whose every listing is a restaurant
 * and none of them has booking switched on (7 December 2026, replacing the
 * 4 December rule that also hid Statements): such an owner has no reservation
 * book to read. Statements always shows. Hotels and guest houses are
 * unchanged, and so is an owner who mixes kinds, because the other kind still
 * has bookings. When the admin switches booking on, Bookings comes back.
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
 * The booking tabs to show. An owner whose every listing is a restaurant with
 * booking off (the admin's switch) has no Bookings tab at all, open bookings
 * or not: the team handles those from the admin. Statements stays, because
 * the monthly statement for receipts guests scanned reaches them either way
 * (7 December 2026). Everyone else sees both.
 */
export function bookingTabs(listings: readonly TabListing[]): {
  bookings: boolean
  statements: boolean
} {
  const hidden =
    listings.length > 0 &&
    listings.every((l) => l.restaurant) &&
    !listings.some((l) => l.bookingEnabled)
  return { bookings: !hidden, statements: true }
}
