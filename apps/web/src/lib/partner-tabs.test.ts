import { describe, expect, it } from 'vitest'
import { bookingTabs, kindCanBook, restaurantOnly } from './partner-tabs'

// Tabs by kind of place, never by the booking switch (15 December 2026).
const canBook = { canBook: true }
const cannotBook = { canBook: false }
const tabs = (bookings: boolean, statements = bookings) => ({ bookings, statements })

describe('bookingTabs', () => {
  it('gives a place that can book both tabs, booking on or off', () => {
    expect(bookingTabs([canBook])).toEqual(tabs(true))
  })
  it('gives a place that can never book neither tab', () => {
    expect(bookingTabs([cannotBook])).toEqual(tabs(false))
  })
  it('keeps Statements for a place that cannot book but has statements', () => {
    expect(bookingTabs([cannotBook], { hasStatements: true })).toEqual(tabs(false, true))
  })
  it('shows both when any chosen listing can book', () => {
    expect(bookingTabs([cannotBook, canBook])).toEqual(tabs(true))
  })
  it('keeps both when the owner has no listing yet', () => {
    expect(bookingTabs([])).toEqual(tabs(true))
  })
})

describe('kindCanBook', () => {
  it('says no for the kinds without booking, and booking soon ones', () => {
    for (const kind of [
      'cafes',
      'pools',
      'historic-sites',
      'festivals',
      'activities',
      'malls',
      'gyms',
      'services',
      'nightlife',
      'guided-tours',
    ]) {
      expect(kindCanBook([kind])).toBe(false)
    }
  })
  it('says yes for hotels, getaways and restaurants', () => {
    for (const kind of ['hotels', 'getaways', 'restaurants']) expect(kindCanBook([kind])).toBe(true)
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
