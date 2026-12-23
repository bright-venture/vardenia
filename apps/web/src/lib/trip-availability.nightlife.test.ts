import { describe, expect, it } from 'vitest'
import { tripVerdictFor } from './trip-availability'

/**
 * The directory card's line at a nightlife venue (23 December 2026): the
 * booking form's own rules. It used to count one table for the whole venue,
 * and it did not know the last booking. 2 October 2026 is a Friday.
 */

const NOW = new Date('2026-10-01T08:00:00Z')
const trip = { date: '2026-10-02', time: '22:00', party: 2, nights: 1 }
const held = {
  start: new Date('2026-10-02T18:30:00Z'),
  end: new Date('2026-10-02T20:30:00Z'),
  status: 'confirmed' as const,
  area: null,
}
const open = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
  day,
  opens: '21:00',
  closes: '03:00',
}))

const venue = (extra: Record<string, unknown> = {}) => ({
  id: 3,
  booking: { enabled: true, capacity: 1, maxPartySize: 12, lastBookingMinutes: 60 },
  openingHours: open,
  subcategories: ['nightlife'],
  ...extra,
})

describe('tripVerdictFor at a nightlife venue', () => {
  it('is never full, however many bookings there are', () => {
    expect(tripVerdictFor(venue(), trip, [held, held, held], [], NOW)).toEqual({ kind: 'free' })
  })

  it('takes the last booking and nothing after it, past midnight too', () => {
    const at = (time: string) =>
      tripVerdictFor(venue(), { ...trip, date: '2026-10-03', time }, [], [], NOW)
    expect(at('02:00')).toEqual({ kind: 'free' })
    expect(at('02:30')).toEqual({ kind: 'other' })
  })

  it('is closed on a night the owner marked closed, until the night ends', () => {
    const closed = venue({
      visit: { eventNights: [{ id: 'e1', name: 'Private event', day: 'fri', closed: true }] },
    })
    expect(tripVerdictFor(closed, trip, [], [], NOW)).toEqual({ kind: 'closed' })
    // 01:00 on Saturday is still Friday night.
    expect(
      tripVerdictFor(closed, { ...trip, date: '2026-10-03', time: '01:00' }, [], [], NOW),
    ).toEqual({ kind: 'closed' })
    expect(tripVerdictFor(closed, { ...trip, date: '2026-10-03' }, [], [], NOW)).toEqual({
      kind: 'free',
    })
  })

  it('names a party no table type seats', () => {
    const tables = venue({
      nightlife: {
        tableTypes: [
          { id: 'bar', name: 'Bar', minSeats: 1, maxSeats: 2 },
          { id: 'lounge', name: 'Lounge', minSeats: 3, maxSeats: 8 },
        ],
      },
    })
    expect(tripVerdictFor(tables, trip, [], [], NOW)).toEqual({ kind: 'free' })
    expect(tripVerdictFor(tables, { ...trip, party: 10 }, [], [], NOW)).toEqual({ kind: 'party' })
  })
})
