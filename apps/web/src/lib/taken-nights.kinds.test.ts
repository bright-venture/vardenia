import { describe, expect, it } from 'vitest'
import { beirutInstant } from './beirut'
import { hotelFullNightsOf, nightlifeClosedNightsOf, restaurantClosedDaysOf } from './taken-nights'

const type = (
  id: number,
  rooms: number,
  periods?: { startsOn: string; endsOn: string; rooms: number }[],
) => ({
  id,
  rooms,
  sleepsAdults: 2,
  options: [],
  active: true,
  ...(periods ? { periods } : {}),
})

const stay = (from: string, to: string, roomType: number, count: number) => ({
  start: beirutInstant(from, '15:00')!,
  end: beirutInstant(to, '11:00')!,
  status: 'confirmed' as const,
  lines: [{ roomType, count }],
})

describe('hotelFullNightsOf', () => {
  it('crosses a night only when every room type is sold out', () => {
    const types = [type(1, 1), type(2, 1)]
    const existing = [
      stay('2026-12-20', '2026-12-22', 1, 1),
      stay('2026-12-21', '2026-12-23', 2, 1),
    ]
    expect(hotelFullNightsOf(types, existing, [], '2026-12-19', '2026-12-25')).toEqual([
      '2026-12-21',
    ])
  })

  it('crosses closed days and nights no period opens', () => {
    const types = [type(1, 2, [{ startsOn: '2026-12-19', endsOn: '2026-12-22', rooms: 2 }])]
    expect(
      hotelFullNightsOf(
        types,
        [],
        [{ startsOn: '2026-12-20', endsOn: '2026-12-20' }],
        '2026-12-19',
        '2026-12-24',
      ),
    ).toEqual(['2026-12-20', '2026-12-23', '2026-12-24'])
  })

  it('with no active room type, crosses only closed days', () => {
    expect(
      hotelFullNightsOf(
        [],
        [],
        [{ startsOn: '2026-12-20', endsOn: '2026-12-21' }],
        '2026-12-19',
        '2026-12-24',
      ),
    ).toEqual(['2026-12-20', '2026-12-21'])
  })
})

describe('restaurantClosedDaysOf', () => {
  // 14 December 2026 is a Monday.
  const hours = [
    { day: 'tue' as const, opens: '12:00', closes: '23:00' },
    { day: 'wed' as const, opens: '12:00', closes: '23:00' },
    { day: 'thu' as const, opens: '12:00', closes: '23:00' },
    { day: 'fri' as const, opens: '19:00', closes: '02:00' },
    { day: 'mon' as const, closed: true },
  ]

  it('crosses weekdays with no session, and keeps the day after a late night open', () => {
    // Saturday's 00:00-02:00 belongs to Friday's session, so Saturday is open;
    // Sunday and Monday have none.
    expect(restaurantClosedDaysOf(hours, [], '2026-12-14', '2026-12-21')).toEqual([
      '2026-12-14',
      '2026-12-20',
      '2026-12-21',
    ])
  })

  it('adds the closed days the venue entered', () => {
    expect(
      restaurantClosedDaysOf(
        hours,
        [{ startsOn: '2026-12-16', endsOn: '2026-12-16' }],
        '2026-12-15',
        '2026-12-17',
      ),
    ).toEqual(['2026-12-16'])
  })

  it('with no hours recorded, crosses only closed days (the booking accepts any time then)', () => {
    expect(
      restaurantClosedDaysOf(
        [],
        [{ startsOn: '2026-12-16', endsOn: '2026-12-16' }],
        '2026-12-14',
        '2026-12-20',
      ),
    ).toEqual(['2026-12-16'])
  })
})

describe('nightlifeClosedNightsOf', () => {
  // 14 December 2026 is a Monday.
  const hours = [
    { day: 'thu' as const, opens: '21:00', closes: '03:00' },
    { day: 'fri' as const, opens: '21:00', closes: '03:00' },
  ]

  it('a late session does not open the next night', () => {
    expect(nightlifeClosedNightsOf(hours, [], [], '2026-12-17', '2026-12-20')).toEqual([
      '2026-12-19',
      '2026-12-20',
    ])
  })

  it('hours listed in the small hours belong to the evening before', () => {
    const late = [{ day: 'sat' as const, opens: '00:00', closes: '04:00' }]
    expect(nightlifeClosedNightsOf(late, [], [], '2026-12-17', '2026-12-20')).toEqual([
      '2026-12-17',
      '2026-12-19',
      '2026-12-20',
    ])
  })

  it('crosses an event night closed to bookings, unless a dated night opens that date', () => {
    const nights = [
      { id: 'a', name: 'Private Fridays', day: 'fri', closed: true },
      { id: 'b', name: 'Christmas party', date: '2026-12-25' },
    ]
    expect(nightlifeClosedNightsOf([], [], nights, '2026-12-14', '2026-12-31')).toEqual([
      '2026-12-18',
    ])
  })

  it('adds the closed dates the venue entered', () => {
    const closed = [{ startsOn: '2026-12-17', endsOn: '2026-12-17' }]
    expect(nightlifeClosedNightsOf(hours, closed, [], '2026-12-17', '2026-12-18')).toEqual([
      '2026-12-17',
    ])
  })
})
