import { describe, expect, it } from 'vitest'
import { eventNightsOf, nightlifeConfigOf, nightlifePublicOf } from './nightlife-config'

const business = {
  visit: {
    eventNights: [
      {
        id: 'n1',
        name: 'Oriental Fridays',
        type: 'oriental-night',
        day: 'fri',
        startTime: '22:00',
        closed: false,
      },
      { id: 'n2', name: 'New Year', date: '2026-12-31', closed: true },
      { name: '', day: 'sat' },
      { id: 'n3', name: 'Odd', type: 'not-a-type', day: 'sun' },
    ],
  },
  nightlife: {
    tableTypes: [
      { id: 't1', name: 'Lounge', note: 'Sofas', minSeats: 2, maxSeats: 4 },
      { id: 't2' },
    ],
    packages: [
      {
        id: 'p1',
        name: 'Open Bar',
        price: '45',
        unit: 'per-guest',
        minGuests: 2,
        nights: ['n1'],
        active: true,
      },
      { id: 'p2', name: 'Off', price: 10, unit: 'weird', active: false },
      { id: 'p3', name: 'No price' },
    ],
    extras: [{ id: 'e1', name: 'Cake', price: 10, unit: 'each' }],
    rules: { minAge: 18, holdMinutes: null, dressCode: '' },
  },
}

describe('nightlifeConfigOf', () => {
  it('maps rows, reading numbers and dropping unusable rows', () => {
    const c = nightlifeConfigOf(business)
    expect(c.tableTypes).toEqual([
      { id: 't1', name: 'Lounge', note: 'Sofas', minSeats: 2, maxSeats: 4 },
    ])
    expect(c.packages?.map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(c.packages?.[0]).toMatchObject({
      price: 45,
      unit: 'per-guest',
      minGuests: 2,
      nights: ['n1'],
    })
    // An unknown unit falls back to per table; an inactive package is kept (it is refused when chosen).
    expect(c.packages?.[1]).toMatchObject({ unit: 'per-table', active: false })
    expect(c.extras).toEqual([{ id: 'e1', name: 'Cake', price: 10, unit: 'each', active: true }])
    expect(c.rules).toEqual({ minAge: 18, dressCode: null, holdMinutes: null })
  })

  it('is empty for a listing with no setup', () => {
    expect(nightlifeConfigOf({})).toEqual({
      tableTypes: [],
      smokingSection: false,
      packages: [],
      extras: [],
      rules: null,
    })
    expect(nightlifeConfigOf(null)).toEqual({
      tableTypes: [],
      smokingSection: false,
      packages: [],
      extras: [],
      rules: null,
    })
  })
})

describe('eventNightsOf', () => {
  it('maps nights, dropping rows without a name and unknown types', () => {
    const nights = eventNightsOf(business)
    expect(nights.map((n) => n.id)).toEqual(['n1', 'n2', 'n3'])
    expect(nights[0]).toMatchObject({
      type: 'oriental-night',
      day: 'fri',
      startTime: '22:00',
      closed: false,
    })
    expect(nights[1]).toMatchObject({ date: '2026-12-31', closed: true })
    expect(nights[2]!.type).toBeNull()
  })
  it('is empty when there are none', () => {
    expect(eventNightsOf({})).toEqual([])
  })
})

describe('nightlifePublicOf', () => {
  it('is null for a listing that is not nightlife', () => {
    expect(nightlifePublicOf({ subcategories: ['restaurants'], ...business })).toBeNull()
    expect(nightlifePublicOf(null)).toBeNull()
  })

  it('offers only active packages and extras, and every event night', () => {
    const view = nightlifePublicOf({ subcategories: ['nightlife'], ...business })!
    expect(view.packages.map((p) => p.id)).toEqual(['p1'])
    expect(view.extras.map((e) => e.id)).toEqual(['e1'])
    expect(view.eventNights.map((n) => n.id)).toEqual(['n1', 'n2', 'n3'])
    expect(view.tableTypes.map((t) => t.id)).toEqual(['t1'])
    expect(view.rules).toEqual({ minAge: 18, dressCode: null, holdMinutes: null })
    expect(view.hasOptions).toBe(true)
  })

  it('reads the entry and minimum charge the venue lists, and none when absent', () => {
    const view = nightlifePublicOf({
      subcategories: ['nightlife'],
      guestPrices: [
        { kind: 'entry', price: 15 },
        { kind: 'minimum-charge', price: 50 },
        { kind: 'child', price: 5 },
      ],
    })!
    expect(view.entryPrice).toBe(15)
    expect(view.minimumCharge).toBe(50)
    const none = nightlifePublicOf({ subcategories: ['nightlife'] })!
    expect(none.entryPrice).toBeNull()
    expect(none.minimumCharge).toBeNull()
  })

  it('has no options for a venue with no setup, and still returns a view', () => {
    const view = nightlifePublicOf({ subcategories: ['nightlife'] })!
    expect(view.hasOptions).toBe(false)
    expect(view.packages).toEqual([])
    expect(view.hasRules).toBe(false)
  })

  it('says when the venue has house rules to accept', () => {
    expect(nightlifePublicOf({ subcategories: ['nightlife'], ...business })!.hasRules).toBe(true)
    expect(
      nightlifePublicOf({
        subcategories: ['nightlife'],
        nightlife: { rules: { holdMinutes: 15 } },
      })!.hasRules,
    ).toBe(true)
  })
})
