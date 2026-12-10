import { describe, expect, it } from 'vitest'
import { bookingTabs, restaurantOnly } from './partner-tabs'

const restaurant = (bookingEnabled: boolean) => ({ restaurant: true, bookingEnabled })
const hotel = (bookingEnabled: boolean) => ({ restaurant: false, bookingEnabled })
const guestHouse = (bookingEnabled: boolean) => ({
  restaurant: false,
  guestHouse: true,
  bookingEnabled,
})
const both = { bookings: true, statements: true }

describe('bookingTabs (9 December 2026)', () => {
  it('hides Bookings and Statements for a restaurant-only owner with booking off', () => {
    const off = { bookings: false, statements: false }
    expect(bookingTabs([restaurant(false)])).toEqual(off)
    expect(bookingTabs([restaurant(false), restaurant(false)])).toEqual(off)
  })
  it('shows both once any restaurant has booking on', () => {
    expect(bookingTabs([restaurant(true)])).toEqual(both)
    expect(bookingTabs([restaurant(false), restaurant(true)])).toEqual(both)
  })
  it('leaves hotels exactly as before', () => {
    expect(bookingTabs([hotel(false)])).toEqual(both)
    expect(bookingTabs([hotel(true)])).toEqual(both)
  })
  // 10 December 2026: guest houses follow the restaurant rule.
  it('hides both for a guest house owner with booking off, shows them when on', () => {
    expect(bookingTabs([guestHouse(false)])).toEqual({ bookings: false, statements: false })
    expect(bookingTabs([guestHouse(true)])).toEqual(both)
  })
  it('hides both for restaurants and guest houses all with booking off', () => {
    expect(bookingTabs([restaurant(false), guestHouse(false)])).toEqual({
      bookings: false,
      statements: false,
    })
    expect(bookingTabs([restaurant(false), guestHouse(true)])).toEqual(both)
  })
  it('keeps both when a hotel is among the listings', () => {
    expect(bookingTabs([guestHouse(false), hotel(false)])).toEqual(both)
  })
  it('shows both to an owner who mixes kinds', () => {
    expect(bookingTabs([restaurant(false), hotel(false)])).toEqual(both)
  })
  it('shows both when the owner has no listing yet', () => {
    expect(bookingTabs([])).toEqual(both)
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
