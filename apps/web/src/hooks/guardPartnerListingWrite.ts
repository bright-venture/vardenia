import { APIError, type CollectionBeforeOperationHook, type PayloadRequest } from 'payload'
import {
  LAST_BOOKING_CHOICES,
  PARTNER_EDITABLE_BOOKING_KEYS,
  PARTNER_EDITABLE_FIELDS,
  RESTAURANT_ONLY_BOOKING_KEYS,
  STAY_ONLY_BOOKING_KEYS,
  isRestaurantListing,
  isNightlifeListing,
  isServiceListing,
  isWholePropertyStay,
} from '@vardenia/core'
import { BUSINESS_USER_COLLECTION, ownedBusinessIds } from '../access/index'
import { ShapeProblem, checkAllowedBody, mediaIdsIn } from '../lib/field-shape'
import { assertOwnMedia } from '../lib/partner-media'
import { BOOKING_NEEDS_HOURS_MESSAGE, bookingNeedsHours } from '../lib/booking-hours'

/**
 * What a partner may change on their own listing (Task 3, 20 November 2026).
 *
 * `access.update` (staffOrOwnedListing) decides which rows a business-user can
 * reach: the listings attached to their account. This decides what they may
 * send, and it is the load-bearing half, because Payload's field-level access
 * only covers the fields that declare it - a partner could otherwise publish
 * their listing, move it to another category or clear its listing number.
 *
 *  - Every top-level key must be on core PARTNER_EDITABLE_FIELDS and a real
 *    field of the listing. Everything else is refused with a 400 naming it:
 *    `_status`, tier, slug, the commercial, magazine and submission fields,
 *    Payload's own `id`/`createdAt`/`deletedAt`, and any name nobody thought of.
 *  - Inside an allowed group, array row or block, every key must be a field of
 *    that group (plus a row's own `id`). Unknown sub-keys are REFUSED, not
 *    stripped, so `contact: { _status: ... }` or a made-up key fails loudly.
 *    Relations must be plain ids, not objects.
 *  - `booking` only inside core PARTNER_EDITABLE_BOOKING_KEYS (restaurant
 *    booking, 4 December 2026). Auto-confirm, capacity and every other rule
 *    are refused with a 400 naming the key. The cancellation notice is open
 *    to the owner of a restaurant, a hotel or a guest house (core
 *    isServiceListing, Task 12b); switching booking on or off and how long a
 *    table is held to a restaurant's only (RESTAURANT_ONLY_BOOKING_KEYS, a
 *    400 naming the key). The owner of any other kind of place is refused
 *    `booking` outright, as before.
 *  - Media named in the body must already be on this listing or have been
 *    uploaded by this partner (lib/partner-media).
 *  - One listing at a time: an update by `where` is refused, and so is one
 *    that reaches into the trash (`trash: true`).
 *
 * A `beforeOperation` hook, like guardSelfAccountUpdate, because it sees the
 * body as sent - REST JSON, form data and local API alike - before Payload
 * fills in defaults, and because it knows whether the write overrides access.
 *
 * Staff pass untouched. So does the server's own code (`overrideAccess`),
 * including writes made inside a partner's request: ensureQrCode and
 * autoTranslateListing update the listing with the partner's `req` after their
 * save. Customers and anonymous callers are refused by access; creating and
 * deleting a listing stay staff-only there too.
 */
export const guardPartnerListingWrite: CollectionBeforeOperationHook = async ({
  args,
  operation,
  overrideAccess,
  collection,
  req,
}) => {
  if (operation !== 'update') return args
  if (overrideAccess === true || (args as { overrideAccess?: boolean })?.overrideAccess === true) {
    return args
  }
  const user = req?.user as { id?: string | number; collection?: string } | null | undefined
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return args

  const { id, data, trash } = args as { id?: string | number; data?: unknown; trash?: boolean }
  if (id === undefined || id === null || id === '') {
    throw new APIError('Update one listing at a time.', 400, null, true)
  }
  // `?trash=true` lets an update reach a listing in the trash. A trashed
  // listing is the team's to restore or delete, not the owner's to edit.
  if (trash === true) {
    throw new APIError('A listing in the trash cannot be edited.', 400, null, true)
  }

  let media: (string | number)[]
  try {
    media = checkAllowedBody(data, collection.fields, PARTNER_EDITABLE_FIELDS, {
      booking: PARTNER_EDITABLE_BOOKING_KEYS,
    })
  } catch (error) {
    if (error instanceof ShapeProblem) throw new APIError(error.message, 400, null, true)
    throw error
  }

  if (!ownedBusinessIds(user).map(String).includes(String(id))) {
    throw new APIError('You can only edit your own listings.', 403, null, true)
  }

  // `booking`: the notice at the three services, the rest at a restaurant.
  const sendsBooking = Object.hasOwn(data as object, 'booking')
  // Hours are judged with booking (final review D2): clearing them while on.
  const sendsHours = Object.hasOwn(data as object, 'openingHours')

  // The listing as saved, loaded once for whichever check below needs it.
  const needsSaved = sendsBooking || sendsHours || (media.length > 0 && user.id !== undefined)
  const saved = needsSaved
    ? await req.payload
        .findByID({ collection: 'businesses', id, depth: 0, overrideAccess: true, req })
        .catch(() => null)
    : null

  if (sendsBooking) {
    // The saved kind of place, not the body's: subcategories are staff-only.
    const raw = (saved as { subcategories?: unknown } | null)?.subcategories
    const subcategories = Array.isArray(raw) ? (raw as string[]) : []
    // A nightlife venue (only kind) takes the restaurant's settings (18 December 2026).
    const nightlife = isNightlifeListing(subcategories)
    if (!isServiceListing(subcategories) && !nightlife) {
      throw new APIError('"booking" cannot be changed from a partner account.', 400, null, true)
    }
    if (!isRestaurantListing(subcategories) && !nightlife) {
      // checkAllowedBody has already proved `booking` is a plain object.
      const sent = Object.keys((data as { booking: object }).booking)
      const key = RESTAURANT_ONLY_BOOKING_KEYS.find((name) => sent.includes(name))
      if (key) {
        throw new APIError(`"booking.${key}" can only be set on a restaurant.`, 400, null, true)
      }
    }
    // Check-in and check-out (10 December 2026): a hotel's or guest house's.
    {
      const sent = Object.keys((data as { booking: object }).booking)
      const key = STAY_ONLY_BOOKING_KEYS.find((name) => sent.includes(name))
      if (key && !takesCheckInTimes(subcategories)) {
        throw new APIError(
          `"booking.${key}" can only be set on a hotel or guest house.`,
          400,
          null,
          true,
        )
      }
    }
    /*
     * The notice's range, checked here (Task 12b fix). The field's own 0-72
     * validate does not run on an owner's save: its admin condition sees only
     * the request body, which carries no `subcategories`, so Payload skips it.
     * A whole number from 0 to 72, or null to clear it; anything else is 400.
     */
    const booking = (data as { booking: Record<string, unknown> }).booking
    if (Object.hasOwn(booking, 'cancellationNoticeHours')) {
      const hours = booking.cancellationNoticeHours
      const ok =
        hours === null ||
        hours === undefined ||
        (typeof hours === 'number' && Number.isInteger(hours) && hours >= 0 && hours <= 72)
      if (!ok) {
        throw new APIError(
          '"booking.cancellationNoticeHours" must be a whole number of hours from 0 to 72, or empty.',
          400,
          null,
          true,
        )
      }
    }
    // The last booking before closing (22 December 2026): one of the choices.
    if (
      Object.hasOwn(booking, 'lastBookingMinutes') &&
      !LAST_BOOKING_CHOICES.some((choice) => String(choice) === booking.lastBookingMinutes)
    ) {
      throw new APIError(
        `"booking.lastBookingMinutes" must be one of ${LAST_BOOKING_CHOICES.join(', ')}.`,
        400,
        null,
        true,
      )
    }
    if (Object.hasOwn(booking, 'leadTimeMinutes')) {
      const minutes = booking.leadTimeMinutes
      if (!(
        typeof minutes === 'number' &&
        Number.isInteger(minutes) &&
        minutes >= 0 &&
        minutes <= 1440
      )) {
        throw new APIError(
          '"booking.leadTimeMinutes" must be a whole number of minutes from 0 to 1440.',
          400,
          null,
          true,
        )
      }
    }
    /*
     * Group sizes and how far ahead (9 December 2026): whole numbers in a
     * sane range, and the smallest group never above the largest, judged with
     * the saved value for whichever of the two is not sent.
     */
    const whole = (value: unknown, min: number, max: number) =>
      typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    for (const key of ['minPartySize', 'maxPartySize'] as const) {
      if (Object.hasOwn(booking, key) && !whole(booking[key], 1, 100)) {
        throw new APIError(
          `"booking.${key}" must be a whole number from 1 to 100.`,
          400,
          null,
          true,
        )
      }
    }
    if (Object.hasOwn(booking, 'minPartySize') || Object.hasOwn(booking, 'maxPartySize')) {
      const stored = ((saved as { booking?: Record<string, unknown> } | null)?.booking ??
        {}) as Record<string, unknown>
      const pick = (key: string) =>
        Object.hasOwn(booking, key) ? booking[key] : (stored[key] ?? null)
      const low = pick('minPartySize')
      const high = pick('maxPartySize')
      if (typeof low === 'number' && typeof high === 'number' && low > high) {
        throw new APIError(
          '"booking.minPartySize" cannot be more than "booking.maxPartySize".',
          400,
          null,
          true,
        )
      }
    }
    /*
     * Check-in and check-out: 24-hour "HH:MM", or null to fall back to 15:00 and
     * 11:00. Check-out may not be later than check-in, judged with the saved
     * value for whichever is not sent: otherwise one guest's last morning
     * overlaps the next guest's arrival and back-to-back stays are refused.
     */
    for (const key of ['checkInTime', 'checkOutTime'] as const) {
      if (Object.hasOwn(booking, key) && !isClockOrEmpty(booking[key])) {
        throw new APIError(
          `"booking.${key}" must be a 24-hour time like 15:00, or empty.`,
          400,
          null,
          true,
        )
      }
    }
    if (Object.hasOwn(booking, 'checkInTime') || Object.hasOwn(booking, 'checkOutTime')) {
      const stored = ((saved as { booking?: Record<string, unknown> } | null)?.booking ??
        {}) as Record<string, unknown>
      const pick = (key: string, fallback: string) => {
        const value = Object.hasOwn(booking, key) ? booking[key] : stored[key]
        return typeof value === 'string' && value ? value : fallback
      }
      if (pick('checkOutTime', '11:00') > pick('checkInTime', '15:00')) {
        throw new APIError(
          '"booking.checkOutTime" cannot be later than "booking.checkInTime".',
          400,
          null,
          true,
        )
      }
    }
    // The longest stay (10 December 2026): whole nights, 1 to 365, or empty
    // for the default.
    if (Object.hasOwn(booking, 'maxDurationMinutes')) {
      const value = booking.maxDurationMinutes
      if (value !== null && !(whole(value, 1440, 1440 * 365) && (value as number) % 1440 === 0)) {
        throw new APIError(
          '"booking.maxDurationMinutes" must be whole nights (1440 minutes each), 1 to 365 nights, or empty.',
          400,
          null,
          true,
        )
      }
    }
    if (Object.hasOwn(booking, 'maxAdvanceDays') && !whole(booking.maxAdvanceDays, 1, 730)) {
      throw new APIError(
        '"booking.maxAdvanceDays" must be a whole number of days from 1 to 730.',
        400,
        null,
        true,
      )
    }
  }

  /*
   * Booking needs opening hours (final review D2): no switching it on for a
   * restaurant with no usable hours, nor clearing them while it is on. Judged
   * on the saved listing merged with the body, so hours sent in the same save
   * count, and a legacy row already on with no hours is not blocked. The
   * collection hook (hooks/guardBookingHours) applies the same rule to staff.
   */
  if ((sendsBooking || sendsHours) && saved) {
    const raw = (saved as { subcategories?: unknown }).subcategories
    if (
      bookingNeedsHours({
        subcategories: Array.isArray(raw) ? (raw as string[]) : [],
        stored: saved as unknown as Record<string, unknown>,
        data: data as Record<string, unknown>,
      })
    ) {
      throw new APIError(BOOKING_NEEDS_HOURS_MESSAGE, 400, null, true)
    }
  }

  if (media.length > 0 && user.id !== undefined) {
    await assertOwnMedia({
      req: req as PayloadRequest,
      partnerId: user.id,
      ids: media,
      alreadyOn: saved ? mediaIdsIn(saved, collection.fields) : [],
    })
  }

  return args
}

/** A 24-hour "HH:MM", or nothing (the 15:00 / 11:00 defaults). */
function isClockOrEmpty(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

/** A hotel or a guest house: the listings that have check-in times. */
function takesCheckInTimes(subcategories: readonly string[]): boolean {
  return isWholePropertyStay(subcategories) || subcategories.includes('hotels')
}
