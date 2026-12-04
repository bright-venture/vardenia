import { describe, expect, it } from 'vitest'
import { bookingTabs, openBookingsWhere, restaurantOnly } from './partner-tabs'

const restaurant = (bookingEnabled: boolean) => ({ restaurant: true, bookingEnabled })
const hotel = (bookingEnabled: boolean) => ({ restaurant: false, bookingEnabled })
const both = { bookings: true, statements: true }

describe('bookingTabs', () => {
  it('hides both for a restaurant-only owner with booking off and nothing pending', () => {
    expect(bookingTabs([restaurant(false)], 0)).toEqual({ bookings: false, statements: false })
    expect(bookingTabs([restaurant(false), restaurant(false)], 0)).toEqual({
      bookings: false,
      statements: false,
    })
  })
  it('keeps Bookings (not Statements) while a request is pending', () => {
    expect(bookingTabs([restaurant(false)], 2)).toEqual({ bookings: true, statements: false })
  })
  it('keeps Bookings while a confirmed booking is not yet marked completed or no-show', () => {
    // The count passed in is openBookingsWhere's: pending and confirmed.
    expect(bookingTabs([restaurant(false)], 1)).toEqual({ bookings: true, statements: false })
  })
  it('shows both once any restaurant has booking on', () => {
    expect(bookingTabs([restaurant(true)], 0)).toEqual(both)
    expect(bookingTabs([restaurant(false), restaurant(true)], 0)).toEqual(both)
  })
  it('leaves hotels and guest houses exactly as before', () => {
    expect(bookingTabs([hotel(false)], 0)).toEqual(both)
    expect(bookingTabs([hotel(true)], 0)).toEqual(both)
  })
  it('shows both to an owner who mixes kinds', () => {
    expect(bookingTabs([restaurant(false), hotel(false)], 0)).toEqual(both)
  })
  it('shows both when the owner has no listing yet', () => {
    expect(bookingTabs([], 0)).toEqual(both)
  })
})

describe('restaurantOnly', () => {
  it('is true for a plain restaurant', () => {
    expect(restaurantOnly(['restaurants'])).toBe(true)
  })
  it('is false for a hotel that is also a restaurant', () => {
    expect(restaurantOnly(['hotels', 'restaurants'])).toBe(false)
  })
  it('is false for a guest house that is also a restaurant', () => {
    expect(restaurantOnly(['getaways', 'restaurants'])).toBe(false)
  })
  it('is false for a hotel and for no kind at all', () => {
    expect(restaurantOnly(['hotels'])).toBe(false)
    expect(restaurantOnly([])).toBe(false)
  })
})

describe('openBookingsWhere (final review, D1)', () => {
  it('counts every booking still needing the owner: pending, and confirmed whatever its date', () => {
    // A confirmed booking is by definition not yet marked completed or no-show,
    // whether its end is still ahead or already behind.
    expect(openBookingsWhere()).toEqual({ status: { in: ['pending', 'confirmed'] } })
  })
})
