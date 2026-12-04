import { ValidationError, type CollectionBeforeValidateHook } from 'payload'
import { BOOKING_NEEDS_HOURS_MESSAGE, bookingNeedsHours } from '../lib/booking-hours'

/**
 * Booking needs opening hours, on every save of a listing (restaurant booking
 * final review, D2): staff in the admin, the local API and owners alike. The
 * rule is lib/booking-hours; an owner's save is refused earlier, with a 400,
 * by hooks/guardPartnerListingWrite.
 *
 * A collection hook, like guardKindFields, because the booking group's own
 * field validators cannot see the opening hours, and it reads `originalDoc` so
 * a PATCH is judged on the listing after the save. Only a save that switches
 * booking on, or removes the hours while it stays on, is refused: a legacy row
 * already on with no hours can still be edited.
 */
export const guardBookingHours: CollectionBeforeValidateHook = ({ data, originalDoc }) => {
  if (!data) return data
  const stored = (originalDoc ?? {}) as Record<string, unknown>
  const subcategories = (
    Array.isArray(data.subcategories) ? data.subcategories : (stored.subcategories ?? [])
  ) as string[]

  if (bookingNeedsHours({ subcategories, stored, data: data as Record<string, unknown> })) {
    throw new ValidationError({
      collection: 'businesses',
      errors: [{ path: 'openingHours', message: BOOKING_NEEDS_HOURS_MESSAGE }],
    })
  }
  return data
}
