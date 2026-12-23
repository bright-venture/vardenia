import { describe, expect, it } from 'vitest'
import {
  EVENT_TYPES,
  billChangeOf,
  billIsAsBooked,
  eventNightFor,
  fixedBillFor,
  guestsOwnAmount,
  isNightlifeListing,
  nightOf,
  ownerVisitMoves,
  quoteNightlife,
  type EventNight,
  type NightlifeConfig,
} from './nightlife'

describe('isNightlifeListing', () => {
  it('is true only for the nightlife subcategory', () => {
    expect(isNightlifeListing(['nightlife'])).toBe(true)
    expect(isNightlifeListing(['restaurants', 'nightlife'])).toBe(true)
    expect(isNightlifeListing(['restaurants'])).toBe(false)
    expect(isNightlifeListing(null)).toBe(false)
    expect(isNightlifeListing([])).toBe(false)
  })
})

describe('EVENT_TYPES', () => {
  it('lists the eleven types', () => {
    expect(EVENT_TYPES).toHaveLength(11)
    expect(EVENT_TYPES).toContain('one-man-show')
  })
})

describe('nightOf', () => {
  it('keeps a late evening on its own date (winter, Beirut is UTC+2)', () => {
    // Fri 11 Dec 2026 23:30 Beirut = 21:30 UTC
    expect(nightOf(new Date('2026-12-11T21:30:00Z'))).toBe('2026-12-11')
  })
  it('counts 01:00 the next morning as the night before', () => {
    // Sat 12 Dec 2026 01:00 Beirut = Fri 23:00 UTC
    expect(nightOf(new Date('2026-12-11T23:00:00Z'))).toBe('2026-12-11')
  })
  it('starts the new night at 06:00 Beirut', () => {
    // Sat 12 Dec 2026 06:00 Beirut = 04:00 UTC
    expect(nightOf(new Date('2026-12-12T04:00:00Z'))).toBe('2026-12-12')
    expect(nightOf(new Date('2026-12-12T03:59:00Z'))).toBe('2026-12-11')
  })
  it('follows summer time (Beirut is UTC+3)', () => {
    // Sat 11 Jul 2026 01:00 Beirut = Fri 22:00 UTC
    expect(nightOf(new Date('2026-07-10T22:00:00Z'))).toBe('2026-07-10')
    // Sat 11 Jul 2026 21:00 Beirut = 18:00 UTC
    expect(nightOf(new Date('2026-07-11T18:00:00Z'))).toBe('2026-07-11')
  })
})

const weeklyFriday: EventNight = {
  id: 'w',
  name: 'Oriental Fridays',
  type: 'oriental-night',
  day: 'fri',
}
const dated: EventNight = { id: 'd', name: 'New Year', type: 'themed-party', date: '2026-12-11' }

describe('eventNightFor', () => {
  it('matches a weekly night by weekday', () => {
    expect(eventNightFor([weeklyFriday], '2026-12-11')).toEqual(weeklyFriday)
    expect(eventNightFor([weeklyFriday], '2026-12-12')).toBeNull()
  })
  it('lets a dated night win over a weekly one on the same date', () => {
    expect(eventNightFor([weeklyFriday, dated], '2026-12-11')).toEqual(dated)
  })
  it('returns null for none', () => {
    expect(eventNightFor(null, '2026-12-11')).toBeNull()
    expect(eventNightFor([], '2026-12-11')).toBeNull()
  })
})

const config: NightlifeConfig = {
  tableTypes: [
    { id: 'lounge', name: 'Lounge', minSeats: 2, maxSeats: 4 },
    { id: 'bar', name: 'Bar', minSeats: 1, maxSeats: 2 },
  ],
  packages: [
    { id: 'pros', name: 'Prosecco for Two', price: 30, unit: 'per-table', maxGuests: 2 },
    { id: 'open', name: 'Open Bar', price: 45, unit: 'per-guest', minGuests: 2 },
    { id: 'fri', name: 'Friday Special', price: 60, unit: 'per-table', nights: ['w'] },
    { id: 'off', name: 'Retired', price: 10, unit: 'per-table', active: false },
    { id: 'vip', name: 'Lounge Open Bar', price: 80, unit: 'per-table', tableTypes: ['lounge'] },
  ],
  extras: [
    { id: 'cake', name: 'Birthday cake', price: 10, unit: 'each' },
    { id: 'shots', name: 'Shots', price: 5, unit: 'per-guest' },
    { id: 'gone', name: 'Gone', price: 5, unit: 'each', active: false },
  ],
}
const base = {
  config,
  eventNights: [weeklyFriday],
  night: '2026-12-12',
  partySize: 2,
  tableType: 'lounge',
}

describe('quoteNightlife', () => {
  it('quotes table only at zero with no lines', () => {
    expect(quoteNightlife(base)).toMatchObject({ ok: true, total: 0, lines: [], packageName: null })
  })
  it('prices a per-table package once', () => {
    const q = quoteNightlife({ ...base, packageId: 'pros' })
    expect(q).toMatchObject({ ok: true, total: 30, packageName: 'Prosecco for Two' })
  })
  it('prices a per-guest package by party size', () => {
    const q = quoteNightlife({ ...base, partySize: 4, packageId: 'open' })
    expect(q).toMatchObject({ ok: true, total: 180 })
  })
  it('adds an extra to the package, each line rounded', () => {
    const q = quoteNightlife({ ...base, partySize: 3, packageId: 'open', extraId: 'shots' })
    expect(q).toMatchObject({ ok: true, total: 150, extraName: 'Shots' })
    expect(q.ok && q.lines.map((l) => l.amount)).toEqual([135, 15])
  })
  it('prices an extra alone', () => {
    expect(quoteNightlife({ ...base, extraId: 'cake' })).toMatchObject({ ok: true, total: 10 })
  })
  it('refuses a closed event night', () => {
    const closed = { ...weeklyFriday, closed: true }
    expect(quoteNightlife({ ...base, eventNights: [closed], night: '2026-12-11' })).toEqual({
      ok: false,
      reason: 'night-closed',
    })
  })
  it('refuses an unknown table type and a missing one when types exist', () => {
    expect(quoteNightlife({ ...base, tableType: 'nope' })).toEqual({
      ok: false,
      reason: 'table-type-unknown',
    })
    expect(quoteNightlife({ ...base, tableType: undefined })).toEqual({
      ok: false,
      reason: 'table-type-unknown',
    })
  })
  it('allows no table type when the venue has none', () => {
    expect(
      quoteNightlife({ ...base, config: { ...config, tableTypes: [] }, tableType: undefined }).ok,
    ).toBe(true)
  })
  it('refuses a party outside the seats', () => {
    expect(quoteNightlife({ ...base, partySize: 5 })).toEqual({
      ok: false,
      reason: 'party-outside-seats',
    })
    expect(quoteNightlife({ ...base, partySize: 3, tableType: 'bar' })).toEqual({
      ok: false,
      reason: 'party-outside-seats',
    })
  })
  it('refuses an unknown or inactive package', () => {
    expect(quoteNightlife({ ...base, packageId: 'zzz' })).toEqual({
      ok: false,
      reason: 'package-unknown',
    })
    expect(quoteNightlife({ ...base, packageId: 'off' })).toEqual({
      ok: false,
      reason: 'package-unknown',
    })
  })
  it('offers a night-scoped package only on that event night', () => {
    expect(quoteNightlife({ ...base, night: '2026-12-11', packageId: 'fri' })).toMatchObject({
      ok: true,
      total: 60,
    })
    expect(quoteNightlife({ ...base, night: '2026-12-12', packageId: 'fri' })).toEqual({
      ok: false,
      reason: 'package-not-offered',
    })
  })
  it('offers a table-type package only on that table type', () => {
    expect(quoteNightlife({ ...base, tableType: 'lounge', packageId: 'vip' })).toMatchObject({
      ok: true,
      total: 80,
    })
    expect(quoteNightlife({ ...base, partySize: 2, tableType: 'bar', packageId: 'vip' })).toEqual({
      ok: false,
      reason: 'package-not-on-table',
    })
  })
  it('refuses a refusing order: a table-type package without a table type', () => {
    expect(
      quoteNightlife({
        ...base,
        config: { ...config, tableTypes: [] },
        tableType: undefined,
        packageId: 'vip',
      }),
    ).toEqual({ ok: false, reason: 'package-not-on-table' })
  })
  it('refuses a party outside the package limits', () => {
    expect(quoteNightlife({ ...base, partySize: 3, packageId: 'pros' })).toEqual({
      ok: false,
      reason: 'party-outside-package',
    })
    expect(quoteNightlife({ ...base, partySize: 1, tableType: 'bar', packageId: 'open' })).toEqual({
      ok: false,
      reason: 'party-outside-package',
    })
  })
  it('refuses an unknown or inactive extra', () => {
    expect(quoteNightlife({ ...base, extraId: 'zzz' })).toEqual({
      ok: false,
      reason: 'extra-unknown',
    })
    expect(quoteNightlife({ ...base, extraId: 'gone' })).toEqual({
      ok: false,
      reason: 'extra-unknown',
    })
  })
  it('handles a missing config as table only', () => {
    expect(
      quoteNightlife({ config: null, eventNights: null, night: '2026-12-12', partySize: 2 }),
    ).toMatchObject({
      ok: true,
      total: 0,
    })
  })
})

describe('fixedBillFor: a package fixes the bill', () => {
  it('is the price saved with the booking when a package was chosen', () => {
    expect(fixedBillFor({ nightlife: { packageId: 'vip' }, price: { total: 450 } })).toBe(450)
  })
  it('is null with no package, so the venue types the bill as before', () => {
    expect(fixedBillFor({ nightlife: { tableTypeId: 't1' }, price: { total: 450 } })).toBeNull()
    expect(fixedBillFor({ price: { total: 450 } })).toBeNull()
    expect(fixedBillFor(null)).toBeNull()
  })
  it('is null when there is no usable price', () => {
    expect(fixedBillFor({ nightlife: { packageId: 'vip' }, price: { total: 0 } })).toBeNull()
    expect(fixedBillFor({ nightlife: { packageId: 'vip' } })).toBeNull()
  })
})

describe('a bill that is not the booked price', () => {
  const packaged = { nightlife: { packageId: 'p' }, price: { total: 145 } }

  it('is a change only for a package, once another amount is entered', () => {
    expect(billChangeOf({ ...packaged, amount: null })).toBeNull()
    expect(billChangeOf({ ...packaged, amount: 145 })).toBeNull()
    expect(billChangeOf({ price: { total: 145 }, amount: 60 })).toBeNull()
    expect(billChangeOf({ ...packaged, amount: 60, billChangeReason: 'no-package' })).toEqual({
      booked: 145,
      reason: 'no-package',
      note: null,
    })
  })

  it('can be disputed; the booked price cannot', () => {
    expect(billIsAsBooked({ ...packaged, amount: 145 })).toBe(true)
    expect(billIsAsBooked({ ...packaged, amount: 60 })).toBe(false)
    expect(billIsAsBooked({ amount: 60 })).toBe(false)
  })

  it('is not compared with the booked price as if the guest had said it', () => {
    expect(guestsOwnAmount({ ...packaged, guestAmount: 145 })).toBeNull()
    expect(guestsOwnAmount({ ...packaged, guestAmount: 90 })).toBe(90)
    expect(guestsOwnAmount({ guestAmount: 145 })).toBe(145)
  })
})

describe('what a venue may say once a booking starts', () => {
  const start = new Date('2026-12-22T17:00:00Z')
  const at = (time: string, over = {}) =>
    ownerVisitMoves(
      { subcategories: ['nightlife'], start, ...over },
      new Date(`2026-12-22T${time}Z`),
    )

  it('swaps cancelling for "Did not arrive" at the start', () => {
    expect(at('16:59:59')).toEqual({ mayCancel: true, mayMarkNoShow: false })
    expect(at('17:00:00')).toEqual({ mayCancel: false, mayMarkNoShow: true })
    expect(at('23:00:00')).toEqual({ mayCancel: false, mayMarkNoShow: true })
  })

  it('leaves other listings, rooms and unreadable dates to the general rule', () => {
    expect(at('17:30:00', { subcategories: ['restaurants'] })).toBeNull()
    expect(at('17:30:00', { roomBooking: true })).toBeNull()
    expect(at('17:30:00', { start: new Date('x') })).toBeNull()
  })
})
