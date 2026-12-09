import { describe, expect, it } from 'vitest'
import { bookingNeedsHours } from './booking-hours'

/**
 * Final review round 2: the hours rule is for restaurant-only listings (core
 * isRestaurantListing and not canHaveRoomTypes, lib/partner-tabs
 * restaurantOnly), and "usable" means the booking path can read the session.
 */

const on = { booking: { enabled: true } }
const HOURS = [{ day: 'fri', opens: '12:00', closes: '23:00' }]

describe('bookingNeedsHours', () => {
  it('refuses a restaurant switching on with no hours', () => {
    expect(bookingNeedsHours({ subcategories: ['restaurants'], stored: {}, data: on })).toBe(true)
  })

  it('leaves a hotel also filed as a restaurant alone (it books rooms)', () => {
    expect(
      bookingNeedsHours({
        subcategories: ['hotels', 'restaurants'],
        stored: { booking: { enabled: false } },
        data: on,
      }),
    ).toBe(false)
  })

  it('refuses a restaurant whose only session closes at 24:00', () => {
    expect(
      bookingNeedsHours({
        subcategories: ['restaurants'],
        stored: { openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }] },
        data: on,
      }),
    ).toBe(true)
  })

  it('accepts a mix with one readable session', () => {
    expect(
      bookingNeedsHours({
        subcategories: ['restaurants'],
        stored: {},
        data: { ...on, openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }, ...HOURS] },
      }),
    ).toBe(false)
  })
})
