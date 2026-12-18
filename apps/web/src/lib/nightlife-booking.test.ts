import { describe, expect, it } from 'vitest'
import type { EventNight, NightlifeConfig } from '@vardenia/core'
import { beirutInstant } from './beirut'
import { checkNightlifeRequest, hasHouseRules } from './nightlife-booking'
import type { OpeningHour } from './hours'

/**
 * A nightlife table request (17 December 2026): the restaurant rules for
 * hours, closed dates, lead time and party size, then the venue's own table
 * types, packages and house rules. December, so Beirut is UTC+2. 2026-12-18 is
 * a Friday, the 19th a Saturday.
 */

const NOW = new Date('2026-12-10T08:00:00Z')
const at = (date: string, time: string) => beirutInstant(date, time)!

/** Open Friday and Saturday 21:00 to 03:00. */
const hours: OpeningHour[] = [
  { day: 'fri', opens: '21:00', closes: '03:00' },
  { day: 'sat', opens: '21:00', closes: '03:00' },
]
const rules = { enabled: true, leadTimeMinutes: 0, maxAdvanceDays: 60, maxPartySize: 12 }
const friday: EventNight = { id: 'w', name: 'Oriental Fridays', type: 'oriental-night', day: 'fri' }
const config: NightlifeConfig = {
  tableTypes: [{ id: 'lounge', name: 'Lounge', minSeats: 2, maxSeats: 4 }],
  packages: [{ id: 'pros', name: 'Prosecco for Two', price: 30, unit: 'per-table' }],
  extras: [],
  rules: { minAge: 18, dressCode: 'Smart casual' },
}

const check = (over: Partial<Parameters<typeof checkNightlifeRequest>[0]> = {}) =>
  checkNightlifeRequest({
    rules,
    hours,
    closures: [],
    config,
    eventNights: [friday],
    now: NOW,
    start: at('2026-12-18', '22:00'),
    partySize: 2,
    mode: '2h',
    request: { tableType: 'lounge', rulesAccepted: true },
    ...over,
  })

describe('checkNightlifeRequest', () => {
  it('accepts a table-only request and gives the event night and a zero quote', () => {
    const v = check()
    expect(v.ok).toBe(true)
    if (v.ok) {
      expect(v.quote.total).toBe(0)
      expect(v.event).toEqual(friday)
      expect(v.interval.end).toEqual(at('2026-12-19', '00:00'))
    }
  })

  it('prices the package it was sent', () => {
    const v = check({ request: { tableType: 'lounge', packageId: 'pros', rulesAccepted: true } })
    expect(v.ok && v.quote.total).toBe(30)
  })

  it('has no event on a night without one, and still books', () => {
    const v = check({ start: at('2026-12-19', '22:00') })
    expect(v.ok && v.event).toBeNull()
  })

  it('counts a 01:00 start as Friday night: the Friday event, not Saturday', () => {
    const v = check({ start: at('2026-12-19', '01:00') })
    expect(v.ok && v.event?.id).toBe('w')
  })

  it('passes the restaurant refusals through: outside hours, past, closed date', () => {
    expect(check({ start: at('2026-12-18', '15:00') })).toMatchObject({
      ok: false,
      reason: 'closed',
    })
    expect(check({ start: at('2026-12-01', '22:00') })).toMatchObject({
      ok: false,
      reason: 'in-the-past',
    })
    expect(
      check({ closures: [{ startsOn: '2026-12-18', endsOn: '2026-12-18' }] as never }),
    ).toMatchObject({ ok: false, reason: 'closed-period' })
  })

  it.each([
    ['night-closed', { eventNights: [{ ...friday, closed: true }] }],
    ['table-type-unknown', { request: { tableType: 'nope', rulesAccepted: true } }],
    ['party-outside-seats', { partySize: 6 }],
    [
      'package-unknown',
      { request: { tableType: 'lounge', packageId: 'zzz', rulesAccepted: true } },
    ],
    ['extra-unknown', { request: { tableType: 'lounge', extraId: 'zzz', rulesAccepted: true } }],
  ] as const)('refuses with %s', (reason, over) => {
    expect(check(over as never)).toEqual({ ok: false, reason })
  })

  it('refuses when the venue has rules and they were not accepted', () => {
    expect(check({ request: { tableType: 'lounge' } })).toEqual({
      ok: false,
      reason: 'rules-not-accepted',
    })
    expect(check({ request: { tableType: 'lounge', rulesAccepted: false } })).toEqual({
      ok: false,
      reason: 'rules-not-accepted',
    })
  })

  it('does not ask for acceptance when the venue has no rules', () => {
    expect(check({ config: { ...config, rules: null }, request: { tableType: 'lounge' } }).ok).toBe(
      true,
    )
    expect(
      check({
        config: { ...config, rules: { minAge: null, dressCode: '' } },
        request: { tableType: 'lounge' },
      }).ok,
    ).toBe(true)
  })
})

describe('hasHouseRules with a hold time', () => {
  it('counts a hold time on its own as a rule the guest should read and accept', () => {
    expect(hasHouseRules({ rules: { holdMinutes: 15 } })).toBe(true)
    expect(hasHouseRules({ rules: { holdMinutes: 0 } })).toBe(false)
  })
})
