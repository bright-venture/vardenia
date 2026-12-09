import { describe, expect, it } from 'vitest'
import { isRestaurantBooking, offerTodayFor, ownerStayNights } from './booking-kind'

/**
 * Final review fixes (restaurant booking, 4 December 2026): the owner never
 * sees an end time for a table (PRD §7), and a restaurant's "what we can offer
 * today" is shown to the guest at restaurants only.
 */

const at = (iso: string) => iso
const business = (subcategories: string[]) => ({ id: 1, subcategories })

describe('isRestaurantBooking', () => {
  it('is true for any booking carrying a duration tag', () => {
    expect(isRestaurantBooking({ durationMode: '2h', business: business(['hotels']) })).toBe(true)
    expect(isRestaurantBooking({ durationMode: 'open', business: 7 })).toBe(true)
  })
  it('is true for an untagged booking at a restaurant-only listing (made by staff)', () => {
    expect(isRestaurantBooking({ business: business(['restaurants']) })).toBe(true)
  })
  it('is false for hotels and guest houses, and for a hotel also filed as a restaurant', () => {
    expect(isRestaurantBooking({ business: business(['hotels']) })).toBe(false)
    expect(isRestaurantBooking({ business: business(['getaways']) })).toBe(false)
    expect(isRestaurantBooking({ business: business(['hotels', 'restaurants']) })).toBe(false)
    expect(isRestaurantBooking({ business: 3 })).toBe(false)
  })
})

describe('ownerStayNights', () => {
  const lateTable = {
    // 22:00 Beirut, held "open" until 02:00 the next day.
    start: at('2026-12-12T20:00:00Z'),
    end: at('2026-12-13T00:00:00Z'),
  }
  it('is 0 for a restaurant booking that runs past midnight (no end, no nights)', () => {
    expect(ownerStayNights({ ...lateTable, durationMode: 'open' })).toBe(0)
    expect(ownerStayNights({ ...lateTable, business: business(['restaurants']) })).toBe(0)
  })
  it('counts nights for a hotel or guest-house stay, as before', () => {
    const stay = { start: at('2026-12-12T13:00:00Z'), end: at('2026-12-14T09:00:00Z') }
    expect(ownerStayNights({ ...stay, business: business(['hotels']) })).toBe(2)
    expect(ownerStayNights({ ...stay, business: business(['getaways']) })).toBe(2)
    expect(ownerStayNights({ ...lateTable, business: business(['hotels']) })).toBe(1)
  })
  it('is 0 for a booking on one day', () => {
    expect(
      ownerStayNights({
        start: at('2026-12-12T10:00:00Z'),
        end: at('2026-12-12T12:00:00Z'),
        business: business(['hotels']),
      }),
    ).toBe(0)
  })
})

describe('offerTodayFor', () => {
  it("shows a restaurant's offer", () => {
    expect(
      offerTodayFor({
        availabilityToday: ' 21:30 at the bar ',
        business: business(['restaurants']),
      }),
    ).toBe('21:30 at the bar')
  })
  it('shows it at a hotel also filed as a restaurant, like the email', () => {
    expect(
      offerTodayFor({ availabilityToday: 'x', business: business(['hotels', 'restaurants']) }),
    ).toBe('x')
  })
  it('shows nothing at a hotel, a guest house, or an unknown listing', () => {
    expect(offerTodayFor({ availabilityToday: 'x', business: business(['hotels']) })).toBeNull()
    expect(offerTodayFor({ availabilityToday: 'x', business: business(['getaways']) })).toBeNull()
    expect(offerTodayFor({ availabilityToday: 'x', business: 4 })).toBeNull()
  })
  it('shows nothing when empty', () => {
    expect(
      offerTodayFor({ availabilityToday: '  ', business: business(['restaurants']) }),
    ).toBeNull()
    expect(offerTodayFor({ business: business(['restaurants']) })).toBeNull()
  })
})
