import { describe, expect, it } from 'vitest'
import {
  PARTNER_EDITABLE_BOOKING_KEYS,
  PARTNER_EDITABLE_FIELDS,
  RESTAURANT_ONLY_BOOKING_KEYS,
  STAFF_ONLY_LISTING_FIELDS,
} from './partner-fields'

/**
 * The allow-list a partner edits their listing through.
 *
 * Later tasks append to it, which is exactly when a staff-only name can slip in
 * by accident. The second test is the tripwire for that: it fails the moment a
 * field the team owns appears on the partner's side of the line.
 */
describe('PARTNER_EDITABLE_FIELDS', () => {
  it('holds the initial allow-list', () => {
    for (const name of [
      'name',
      'tagline',
      'description',
      'heroImage',
      'gallery',
      'logo',
      'menu',
      'amenities',
      'payments',
      'openingHours',
      'seasonality',
      'address',
      'mapUrl',
      'location',
      'contact',
      'tags',
      'facilities',
      'popularFacilities',
      'propertyHighlights',
      'stay',
      'features',
    ]) {
      expect(PARTNER_EDITABLE_FIELDS).toContain(name)
    }
  })

  it('never contains a staff-only field', () => {
    const overlap = PARTNER_EDITABLE_FIELDS.filter((name) =>
      (STAFF_ONLY_LISTING_FIELDS as readonly string[]).includes(name),
    )
    expect(overlap).toEqual([])
  })

  /**
   * `booking` is on the partner's list, but only through the nested list
   * (restaurant booking, 4 December 2026). It is the tripwire for the booking
   * rules the team keeps: whether a booking confirms itself, how many may
   * overlap, and the rest.
   */
  it('allows booking only through PARTNER_EDITABLE_BOOKING_KEYS', () => {
    expect(PARTNER_EDITABLE_FIELDS).toContain('booking')
    // Group sizes and calendar reach (9 December 2026), check-in and
    // check-out and a guest house's longest stay (10 December 2026).
    expect([...PARTNER_EDITABLE_BOOKING_KEYS]).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'leadTimeMinutes',
      'minPartySize',
      'maxPartySize',
      'maxAdvanceDays',
      'checkInTime',
      'checkOutTime',
      'maxDurationMinutes',
    ])
    for (const staffOnly of [
      'enabled',
      'autoConfirm',
      'capacity',
      'minDurationMinutes',
      'roomTypes',
      'cancellationPolicy',
    ]) {
      expect(PARTNER_EDITABLE_BOOKING_KEYS as readonly string[], staffOnly).not.toContain(staffOnly)
    }
    expect(Object.isFrozen(PARTNER_EDITABLE_BOOKING_KEYS)).toBe(true)
  })

  // Task 12b: the notice is every service's; the table duration stays with
  // restaurants. Switching booking on or off is the admin's (7 December 2026).
  it('keeps durationMode for restaurants only, never the notice', () => {
    expect([...RESTAURANT_ONLY_BOOKING_KEYS]).toEqual([
      'durationMode',
      'minPartySize',
      'maxPartySize',
    ])
    expect(RESTAURANT_ONLY_BOOKING_KEYS as readonly string[]).not.toContain(
      'cancellationNoticeHours',
    )
    for (const key of RESTAURANT_ONLY_BOOKING_KEYS) {
      expect(PARTNER_EDITABLE_BOOKING_KEYS as readonly string[]).toContain(key)
    }
    expect(Object.isFrozen(RESTAURANT_ONLY_BOOKING_KEYS)).toBe(true)
  })

  it('names every field the brief keeps with the team', () => {
    for (const name of [
      '_status',
      'tier',
      'verified',
      'slug',
      'qrCode',
      'contractStartsAt',
      'contractEndsAt',
      'commission',
      'salesOwner',
      'internalNotes',
      'issue',
      'listingNumber',
      'submission',
      'importBatch',
      'category',
      'subcategories',
      'governorate',
      'city',
      'brand',
      'id',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ]) {
      expect(STAFF_ONLY_LISTING_FIELDS).toContain(name)
    }
  })

  it('has no duplicates and cannot be changed at run time', () => {
    expect(new Set(PARTNER_EDITABLE_FIELDS).size).toBe(PARTNER_EDITABLE_FIELDS.length)
    expect(Object.isFrozen(PARTNER_EDITABLE_FIELDS)).toBe(true)
    expect(Object.isFrozen(STAFF_ONLY_LISTING_FIELDS)).toBe(true)
  })
})
