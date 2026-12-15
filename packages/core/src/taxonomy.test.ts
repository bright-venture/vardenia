import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  canHaveRoomTypes,
  canTakeBookings,
  categoryTakesBookings,
  isBookableSubcategory,
  BOOKING_COMING_SOON_KINDS,
  hasBookingComingSoon,
  isComingSoonCategory,
  NOT_PUBLIC_CATEGORIES,
  isWholePropertyStay,
  ROOM_TYPE_SUBCATEGORIES,
  SUBCATEGORY_PARENT,
  WHOLE_PROPERTY_SUBCATEGORIES,
} from './taxonomy'

const kinds = (category: string) =>
  CATEGORIES.find((c) => c.slug === category)!.children.map((child) => child.slug)

describe('the October 2026 list', () => {
  it('has the eight categories, and no healthcare', () => {
    expect(CATEGORIES.map((c) => c.slug)).toEqual([
      'hospitality',
      'food-and-beverage',
      'tourism',
      'weddings',
      'lifestyle',
      'transportation',
      'services',
      'other',
    ])
  })

  it('gives Services and Other one kind each, named like the section, never booked', () => {
    for (const slug of ['services', 'other']) {
      const category = CATEGORIES.find((c) => c.slug === slug)!
      expect(category.children.map((k) => k.slug)).toEqual([slug])
      expect(category.children[0]!.bookable).toBeUndefined()
    }
  })

  it('offers exactly the kinds of place the team chose, in their order', () => {
    expect(kinds('hospitality')).toEqual(['hotels', 'getaways'])
    expect(kinds('food-and-beverage')).toEqual(['restaurants', 'cafes', 'pools', 'nightlife'])
    expect(kinds('tourism')).toEqual(['historic-sites', 'guided-tours', 'festivals', 'activities'])
    expect(kinds('weddings')).toEqual(['event-planners'])
    expect(kinds('lifestyle')).toEqual(['malls', 'gyms'])
    expect(kinds('transportation')).toEqual(['car-rental', 'airport-transfers', 'private-drivers'])
  })

  it('has eighteen kinds of place, each under one category', () => {
    expect(Object.keys(SUBCATEGORY_PARENT)).toHaveLength(18)
  })

  it('carries nothing retired: the old slugs were deleted before launch', () => {
    expect(CATEGORIES.some((c) => c.retired || c.children.some((child) => child.retired))).toBe(
      false,
    )
  })
})

describe('which kinds of place take bookings', () => {
  it('books hotels, getaways and restaurants today', () => {
    for (const slug of ['hotels', 'getaways', 'restaurants']) {
      expect(isBookableSubcategory(slug), slug).toBe(true)
    }
  })

  /**
   * The six other bookable kinds wait until their booking is built (25 November
   * 2026): nightlife and guided tours stay listed with a note, Getting Around
   * is hidden whole. Activities are a listing only, with no note (15 December 2026).
   */
  it('keeps nightlife, tours, car rental and airport transfers coming soon (14 December 2026)', () => {
    for (const slug of BOOKING_COMING_SOON_KINDS) {
      expect(isBookableSubcategory(slug), slug).toBe(false)
    }
    expect([...BOOKING_COMING_SOON_KINDS].sort()).toEqual([
      'airport-transfers',
      'car-rental',
      'guided-tours',
      'nightlife',
    ])
    expect(hasBookingComingSoon(['nightlife'])).toBe(true)
    expect(hasBookingComingSoon(['guided-tours'])).toBe(true)
    expect(hasBookingComingSoon(['restaurants', 'nightlife'])).toBe(false)
    expect(hasBookingComingSoon(['activities'])).toBe(false)
  })

  it('never books activities, planners, drivers or the advertised-only kinds (14 December 2026)', () => {
    for (const slug of [
      'activities',
      'event-planners',
      'private-drivers',
      'cafes',
      'pools',
      'festivals',
      'historic-sites',
      'malls',
      'gyms',
      'services',
    ]) {
      expect(isBookableSubcategory(slug), slug).toBe(false)
      expect(hasBookingComingSoon([slug]), slug).toBe(false)
    }
    for (const slug of ['hotels', 'getaways', 'restaurants']) {
      expect(isBookableSubcategory(slug), slug).toBe(true)
    }
    expect(hasBookingComingSoon(['cafes'])).toBe(false)
    // Weddings opened as a request form (14 December 2026); its listings stay hidden.
    expect(isComingSoonCategory('weddings')).toBe(false)
    expect(NOT_PUBLIC_CATEGORIES).toContain('weddings')
    expect(isComingSoonCategory('transportation')).toBe(true)
    expect(isComingSoonCategory('tourism')).toBe(false)
  })

  it('only advertises pools, cafes, nightlife, festivals, historic sites, gyms and malls', () => {
    for (const slug of [
      'pools',
      'cafes',
      'nightlife',
      'festivals',
      'historic-sites',
      'gyms',
      'malls',
    ]) {
      expect(isBookableSubcategory(slug), slug).toBe(false)
    }
  })

  it('never books a slug it does not know', () => {
    expect(isBookableSubcategory('luxury-hotels')).toBe(false)
    expect(isBookableSubcategory(null)).toBe(false)
  })

  it('lets a listing book when any of its kinds of place can', () => {
    expect(canTakeBookings(['pools', 'hotels'])).toBe(true)
    expect(canTakeBookings(['pools', 'nightlife'])).toBe(false)
    expect(canTakeBookings([])).toBe(false)
  })

  it('knows which sections have anything bookable at all', () => {
    expect(categoryTakesBookings('hospitality')).toBe(true)
    expect(categoryTakesBookings('food-and-beverage')).toBe(true)
    expect(categoryTakesBookings('lifestyle')).toBe(false)
    expect(categoryTakesBookings(null)).toBe(false)
  })
})

describe('rooms or a whole property (Task 6, 20 November 2026)', () => {
  it('sells room types at hotels only', () => {
    expect([...ROOM_TYPE_SUBCATEGORIES]).toEqual(['hotels'])
    expect(canHaveRoomTypes(['hotels'])).toBe(true)
    expect(canHaveRoomTypes(['getaways'])).toBe(false)
    expect(canHaveRoomTypes(['restaurants', null])).toBe(false)
    // A getaway is whole-property first, even filed as a hotel too.
    expect(canHaveRoomTypes(['hotels', 'getaways'])).toBe(false)
  })

  it('sells a getaway as a whole property', () => {
    expect([...WHOLE_PROPERTY_SUBCATEGORIES]).toEqual(['getaways'])
    expect(isWholePropertyStay(['getaways'])).toBe(true)
    expect(isWholePropertyStay(['hotels'])).toBe(false)
    expect(isWholePropertyStay([undefined, 'restaurants'])).toBe(false)
  })
})
