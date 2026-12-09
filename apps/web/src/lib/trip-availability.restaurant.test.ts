import { describe, expect, it } from 'vitest'
import { tripVerdictFor } from './trip-availability'

/**
 * The directory card's line at a restaurant (Task 4, 4 December 2026): the
 * same answer the booking would get - no capacity, so never "full".
 * 3 October 2026 20:00 in Beirut is 17:00 UTC.
 */

const NOW = new Date('2026-10-01T08:00:00Z')
const trip = { date: '2026-10-03', time: '20:00', party: 2, nights: 1 }
const rules = { enabled: true, capacity: 1, minDurationMinutes: 90, maxPartySize: 6 }
const held = (area: string | null) => ({
  start: new Date('2026-10-03T16:30:00Z'),
  end: new Date('2026-10-03T18:30:00Z'),
  status: 'confirmed' as const,
  area,
})
const crowd = [held(null), held(null), held('indoor'), held('indoor'), held('outdoor-smoking')]

const listing = (extra: Record<string, unknown> = {}) => ({
  id: 1,
  booking: rules,
  openingHours: null,
  subcategories: ['restaurants'],
  ...extra,
})

describe('tripVerdictFor at a restaurant', () => {
  it('is free however many bookings there are, without areas', () => {
    expect(tripVerdictFor(listing(), trip, crowd, [], NOW)).toEqual({ kind: 'free' })
  })

  it('is free however many bookings each area holds', () => {
    const areas = [
      { setting: 'indoor', tables: 1 },
      { setting: 'outdoor', smoking: true, tables: 1 },
    ]
    expect(tripVerdictFor(listing({ seatingAreas: areas }), trip, crowd, [], NOW)).toEqual({
      kind: 'free',
    })
  })

  it('is closed outside its sessions, and on a closed date', () => {
    const lunchOnly = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
      day,
      opens: '12:00',
      closes: '16:00',
    }))
    expect(tripVerdictFor(listing({ openingHours: lunchOnly }), trip, [], [], NOW)).toEqual({
      kind: 'closed',
    })
    expect(
      tripVerdictFor(listing(), trip, [], [{ startsOn: '2026-10-03', endsOn: '2026-10-03' }], NOW),
    ).toEqual({ kind: 'closed' })
  })

  it('names a party it cannot seat', () => {
    expect(tripVerdictFor(listing(), { ...trip, party: 8 }, [], [], NOW)).toEqual({ kind: 'party' })
  })

  it('leaves a place that is not a restaurant counting capacity', () => {
    const { subcategories: _drop, ...plain } = listing()
    void _drop
    expect(tripVerdictFor(plain, trip, [held(null)], [], NOW)).toEqual({ kind: 'full' })
  })
})
