import { describe, expect, it } from 'vitest'
import { bookingTabs, kindCanBook } from './partner-tabs'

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
      'guided-tours',
    ]) {
      expect(kindCanBook([kind])).toBe(false)
    }
  })
  it('says yes for hotels, getaways, restaurants and nightlife', () => {
    for (const kind of ['hotels', 'getaways', 'restaurants', 'nightlife'])
      expect(kindCanBook([kind])).toBe(true)
  })
})
