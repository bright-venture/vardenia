import { describe, expect, it } from 'vitest'
import { nearestTime, nightTimesFor } from './night-times'
import type { OpeningHour } from './hours'

// 25 December 2026 is a Friday; Beirut is UTC+2 in winter.
const hours: OpeningHour[] = [
  { day: 'tue', opens: '18:00', closes: '20:00' },
  { day: 'fri', opens: '22:00', closes: '03:00' },
]
const times = (night: string, now: string | null = null, list: OpeningHour[] | null = hours) =>
  nightTimesFor({
    hours: list,
    night,
    leadTimeMinutes: 60,
    now: now === null ? null : new Date(now).getTime(),
  })

describe('nightTimesFor', () => {
  it('offers the half hours the venue is open, up to an hour before closing', () => {
    expect(times('2026-12-22')).toEqual(['18:00', '18:30', '19:00'])
  })

  it('carries a late session past midnight, in the order of the night', () => {
    expect(times('2026-12-25')).toEqual([
      '22:00',
      '22:30',
      '23:00',
      '23:30',
      '00:00',
      '00:30',
      '01:00',
      '01:30',
      '02:00',
    ])
  })

  it('offers nothing on a night with no hours, even after a late one', () => {
    expect(times('2026-12-26')).toEqual([])
  })

  it('leaves out times closer than the notice', () => {
    // 17:40 in Beirut: 18:30 is 50 minutes away, 19:00 is 80.
    expect(times('2026-12-22', '2026-12-22T15:40:00Z')).toEqual(['19:00'])
  })

  it("stops at the venue's own last booking", () => {
    const last = (lastBookingMinutes: number) =>
      nightTimesFor({
        hours,
        night: '2026-12-22',
        leadTimeMinutes: 0,
        lastBookingMinutes,
        now: null,
      })?.at(-1)
    expect([30, 60, 90, 120].map(last)).toEqual(['19:30', '19:00', '18:30', '18:00'])
  })

  it('does not restrict a venue that lists no hours', () => {
    expect(times('2026-12-22', null, [])).toBeNull()
    expect(times('2026-12-22', null, null)).toBeNull()
  })
})

describe('nearestTime', () => {
  it('keeps the wanted time, else the next, else the last', () => {
    expect(nearestTime(['20:00', '21:00'], '21:00')).toBe('21:00')
    expect(nearestTime(['22:00', '00:30'], '21:00')).toBe('22:00')
    expect(nearestTime(['22:00', '00:30'], '23:30')).toBe('00:30')
    expect(nearestTime(['18:00', '19:30'], '21:00')).toBe('19:30')
    expect(nearestTime([], '21:00')).toBe('')
  })
})
