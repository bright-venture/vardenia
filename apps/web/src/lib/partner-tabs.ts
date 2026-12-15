import {
  canHaveRoomTypes,
  canTakeBookings,
  hasBookingComingSoon,
  isRestaurantListing,
} from '@vardenia/core'

/**
 * Which dashboard tabs a partner sees: decided by the kind of place, never by
 * the booking switch (15 December 2026).
 *
 * A place that can take bookings (hotels, getaways, restaurants: core
 * canTakeBookings) always has Bookings and Statements, booking on or off. A
 * place that can never book (cafes, pools, historic sites, festivals,
 * activities, malls, gyms, services, and nightlife and guided tours until their
 * booking is built) has neither, except Statements when it has ever had one,
 * for example after a restaurant was re-filed as a cafe.
 *
 * Before this, both tabs were hidden for a restaurant or guest house with
 * booking switched off (9 and 10 December 2026). That hid unpaid statements
 * too, and the statement email's link answered "not found". Turning booking
 * off or on no longer changes the tabs.
 */
export interface TabListing {
  /** Its kind of place can take bookings (core canTakeBookings). */
  canBook: boolean
}

/** Whether these kinds of place can take bookings at all (core canTakeBookings). */
/** Booking through Vardenia is coming for this kind (nightlife, guided tours), core hasBookingComingSoon. */
export function kindBookingSoon(subcategories: readonly (string | null | undefined)[]): boolean {
  return hasBookingComingSoon(subcategories)
}

export function kindCanBook(subcategories: readonly (string | null | undefined)[]): boolean {
  return canTakeBookings(subcategories)
}

/**
 * The booking tabs to show for the chosen place. `hasStatements`: it has at
 * least one statement that is not a draft, so its history and anything still
 * to pay stay in reach.
 */
export function bookingTabs(
  listings: readonly TabListing[],
  { hasStatements = false }: { hasStatements?: boolean } = {},
): { bookings: boolean; statements: boolean } {
  // No listing yet: keep the tabs, as before; each page explains it is empty.
  const bookings = listings.length === 0 || listings.some((l) => l.canBook)
  return { bookings, statements: bookings || hasStatements }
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
