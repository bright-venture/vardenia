import { describe, expect, it } from 'vitest'
import type { StayConfig } from '@vardenia/core/stay'
import { stayBreakdownFor } from './booking-price'

const stay: StayConfig = {
  nightlyPrice: 200,
  weekendPrice: 260,
  includedGuests: 4,
  maxGuests: 8,
  extraGuestFee: 25,
  minNights: 2,
  cleaningFee: 40,
  seasons: [
    {
      label: 'Ski season',
      startsOn: '2027-01-01',
      endsOn: '2027-03-15',
      nightlyPrice: 300,
      weekendPrice: 350,
    },
  ],
  packages: [{ id: 'wk', label: 'Weekend with Breakfast', price: 500, unit: 'per-stay' }],
}

describe('stayBreakdownFor (guest booking box, 10 December 2026)', () => {
  it('lists each night with its rate, then cleaning, adding up to the total', () => {
    const lines = stayBreakdownFor({ stay, nights: 3, partySize: 2, checkIn: '2026-12-17' })
    expect(lines?.nights).toEqual([
      { day: '2026-12-17', price: 200, rate: 'standard' },
      { day: '2026-12-18', price: 260, rate: 'weekend' },
      { day: '2026-12-19', price: 260, rate: 'weekend' },
    ])
    expect(lines?.extra).toBeNull()
    expect(lines?.cleaningFee).toBe(40)
    expect(lines?.total).toBe(760)
  })

  it('names the season and charges extra guests', () => {
    const lines = stayBreakdownFor({ stay, nights: 2, partySize: 6, checkIn: '2027-01-04' })
    expect(lines?.nights.map((night) => [night.rate, night.seasonLabel, night.price])).toEqual([
      ['season', 'Ski season', 300],
      ['season', 'Ski season', 300],
    ])
    expect(lines?.extra).toEqual({ guests: 2, nights: 2, fee: 25, amount: 100 })
    expect(lines?.total).toBe(740)
  })

  it('shows the package instead of the nights', () => {
    const lines = stayBreakdownFor({
      stay,
      nights: 2,
      partySize: 2,
      checkIn: '2027-01-08',
      packageId: 'wk',
    })
    expect(lines?.nights).toEqual([])
    expect(lines?.package).toMatchObject({ id: 'wk', amount: 500 })
    expect(lines?.total).toBe(540)
  })

  it('is null when the stay cannot be priced', () => {
    expect(stayBreakdownFor({ stay, nights: 2, partySize: 9, checkIn: '2026-12-17' })).toBeNull()
  })
})
