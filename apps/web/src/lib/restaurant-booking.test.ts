import { describe, expect, it } from 'vitest'
import type { SeatingArea } from '@vardenia/core'
import { restaurantInterval } from '@vardenia/core'
import { beirutInstant } from './beirut'
import { checkRestaurantRequest, restaurantSessionsAround } from './restaurant-booking'
import type { OpeningHour } from './hours'

/**
 * A restaurant request (Task 4, 4 December 2026): no capacity, the owner
 * decides. December, so Beirut is UTC+2. 2026-12-13 is a Sunday, the 14th a
 * Monday, the 15th a Tuesday.
 */

const NOW = new Date('2026-12-10T08:00:00Z')
const at = (date: string, time: string) => beirutInstant(date, time)!

const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
/** Lunch and dinner every weekday; Sunday one late session to 02:00. */
const hours: OpeningHour[] = [
  ...weekdays.flatMap((day) => [
    { day, opens: '12:00', closes: '16:00' },
    { day, opens: '19:00', closes: '23:00' },
  ]),
  { day: 'sun', opens: '20:00', closes: '02:00' },
]

const rules = { enabled: true, leadTimeMinutes: 0, maxAdvanceDays: 60, maxPartySize: 12 }

const areas: SeatingArea[] = [
  { key: 'indoor', setting: 'indoor', smoking: false, tables: 2, label: null },
  { key: 'outdoor-smoking', setting: 'outdoor', smoking: true, tables: 1, label: null },
] as SeatingArea[]

const check = (over: Partial<Parameters<typeof checkRestaurantRequest>[0]> = {}) =>
  checkRestaurantRequest({
    rules,
    hours,
    closures: [],
    areas: [],
    area: null,
    now: NOW,
    start: at('2026-12-15', '20:00'),
    partySize: 2,
    mode: '2h',
    ...over,
  })

describe('checkRestaurantRequest', () => {
  it('accepts 1,000 requests for the same hour: there is no capacity', () => {
    const verdicts = Array.from({ length: 1000 }, () => check())
    expect(verdicts.every((v) => v.ok)).toBe(true)
  })

  it('gives the interval to store: start + 2h, or to the session close', () => {
    const start = at('2026-12-15', '20:00')
    expect(check({ start })).toEqual({
      ok: true,
      interval: { start, end: at('2026-12-15', '22:00') },
    })
    expect(check({ start, mode: 'open' })).toEqual({
      ok: true,
      interval: { start, end: at('2026-12-15', '23:00') },
    })
    // Unset means two hours.
    expect(check({ start, mode: null })).toMatchObject({
      interval: { end: at('2026-12-15', '22:00') },
    })
  })

  it('refuses 16:30, between lunch and dinner, as closed', () => {
    expect(check({ start: at('2026-12-15', '16:30') })).toEqual({ ok: false, reason: 'closed' })
  })

  it('refuses a day with no session as closed', () => {
    // Sunday before its 20:00 session.
    expect(check({ start: at('2026-12-13', '13:00') })).toEqual({ ok: false, reason: 'closed' })
  })

  it('refuses a closed date', () => {
    expect(check({ closures: [{ startsOn: '2026-12-15', endsOn: '2026-12-15' }] })).toEqual({
      ok: false,
      reason: 'closed-period',
    })
  })

  it('requires an area on a listing with areas, and refuses one it does not have', () => {
    expect(check({ areas })).toEqual({ ok: false, reason: 'area-required' })
    expect(check({ areas, area: 'outdoor' })).toEqual({ ok: false, reason: 'area-unknown' })
    expect(check({ areas, area: 'indoor' })).toMatchObject({ ok: true })
  })

  it('accepts Monday 00:30 inside Sunday 20:00-02:00', () => {
    const start = at('2026-12-14', '00:30')
    expect(check({ start })).toEqual({
      ok: true,
      interval: { start, end: at('2026-12-14', '02:30') },
    })
    expect(check({ start, mode: 'open' })).toEqual({
      ok: true,
      interval: { start, end: at('2026-12-14', '02:00') },
    })
  })

  it('refuses Monday 02:00, the instant Sunday’s session closes', () => {
    expect(check({ start: at('2026-12-14', '02:00') })).toEqual({ ok: false, reason: 'closed' })
  })

  it('takes a listing without hours at its word: start + 2h, even in open mode', () => {
    const start = at('2026-12-15', '16:30')
    for (const none of [null, undefined, []]) {
      expect(check({ hours: none, start })).toEqual({
        ok: true,
        interval: { start, end: at('2026-12-15', '18:30') },
      })
      expect(check({ hours: none, start, mode: 'open' })).toMatchObject({
        interval: { end: at('2026-12-15', '18:30') },
      })
    }
  })

  it('applies the general rules, most general first', () => {
    expect(check({ rules: { ...rules, enabled: false } })).toEqual({
      ok: false,
      reason: 'bookings-disabled',
    })
    expect(check({ rules: null })).toEqual({ ok: false, reason: 'bookings-disabled' })
    expect(check({ start: new Date('nope') })).toEqual({ ok: false, reason: 'invalid-interval' })
    expect(check({ start: at('2026-12-09', '20:00') })).toEqual({
      ok: false,
      reason: 'in-the-past',
    })
    expect(
      check({ rules: { ...rules, leadTimeMinutes: 60 }, now: new Date(at('2026-12-15', '19:30')) }),
    ).toMatchObject({ ok: false, reason: 'too-soon' })
    expect(check({ start: at('2027-03-15', '20:00') })).toMatchObject({
      ok: false,
      reason: 'too-far-ahead',
    })
    expect(check({ partySize: 0 })).toMatchObject({ ok: false, reason: 'party-too-small' })
    expect(check({ partySize: 13 })).toMatchObject({ ok: false, reason: 'party-too-large' })
    // A closed day beats an area left out.
    expect(check({ areas, closures: [{ startsOn: '2026-12-15', endsOn: '2026-12-15' }] })).toEqual({
      ok: false,
      reason: 'closed-period',
    })
  })

  it('never measures duration: an open booking ten minutes before closing is fine', () => {
    const start = at('2026-12-15', '22:50')
    expect(check({ start, mode: 'open' })).toEqual({
      ok: true,
      interval: { start, end: at('2026-12-15', '23:00') },
    })
  })
})

describe('restaurantSessionsAround', () => {
  it("gives the start day's sessions and yesterday's late one, as instants", () => {
    const sessions = restaurantSessionsAround(hours, at('2026-12-14', '00:30'))
    expect(sessions).toContainEqual({
      opens: at('2026-12-13', '20:00'),
      closes: at('2026-12-14', '02:00'),
    })
    expect(sessions).toContainEqual({
      opens: at('2026-12-14', '19:00'),
      closes: at('2026-12-14', '23:00'),
    })
    expect(
      restaurantInterval({ start: at('2026-12-14', '00:30'), sessions, mode: 'open' })?.end,
    ).toEqual(at('2026-12-14', '02:00'))
  })
})
