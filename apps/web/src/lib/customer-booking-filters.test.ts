import { describe, expect, it } from 'vitest'
import { BOOKING_STATUSES, type BookingStatus } from '@vardenia/core/booking'
import { customerBookingResults as results } from './customer-booking-filters'
import { partitionBookings } from './session'

const visit = (id: number, status: BookingStatus, start: string, end = start) => ({
  id,
  status,
  start,
  end,
})
const periods = partitionBookings(
  [
    visit(1, 'cancelled', '2027-03-23T12:00:00Z'),
    visit(2, 'confirmed', '2027-03-20T22:30:00Z', '2027-03-21T01:00:00Z'),
    visit(3, 'pending', '2027-03-09T12:00:00Z', '2027-03-12T09:00:00Z'),
    visit(4, 'completed', '2027-02-14T12:00:00Z'),
    visit(5, 'no-show', '2027-02-13T10:00:00Z'),
  ],
  Date.parse('2027-03-01T00:00:00Z'),
)

describe('customer booking filters', () => {
  it('preserves the visit ordering and the original sections', () => {
    expect(results(periods, {}).bookings.map((b) => b.id)).toEqual([3, 2])
    expect(results(periods, { period: 'past' }).bookings.map((b) => b.id)).toEqual([1, 4, 5])
    expect(periods.upcoming.map((b) => b.id)).toEqual([2, 3])
  })
  it.each(BOOKING_STATUSES)('finds %s even when the current tab has no matches', (status) => {
    const r = results(periods, { status })
    expect(r.bookings.map((b) => b.status)).toEqual([status])
    expect(r.period).toBe(['pending', 'confirmed'].includes(status) ? 'upcoming' : 'past')
  })
  it.each(['09', '10', '11', '12'])('includes a stay overlapping March %s', (day) => {
    const date = '2027-03-' + day
    expect(results(periods, { from: date, to: date, status: 'pending' }).bookings[0]?.id).toBe(3)
  })
  it('uses Beirut calendar days even when UTC is the previous day', () => {
    expect(results(periods, { status: 'confirmed', to: '2027-03-20' }).bookings).toEqual([])
    expect(results(periods, { status: 'confirmed', from: '2027-03-21' }).bookings[0]?.id).toBe(2)
  })
  it('combines dates and status, and shows empty results for impossible combinations', () => {
    expect(results(periods, { status: 'completed', from: '2027-02-15' }).counts).toEqual({
      upcoming: 0,
      past: 0,
    })
    expect(results(periods, { status: 'cancelled', to: '2027-03-24' }).period).toBe('past')
    expect(results(periods, { period: 'past', status: 'confirmed' }).period).toBe('upcoming')
  })
  it('keeps the selected tab when clearing a search with no matches', () => {
    const r = results(periods, { period: 'past', from: '2028-01-01' })
    expect(r.bookings).toEqual([])
    expect(r.period).toBe('past')
    expect(results(periods, { period: r.period }).counts.past).toBe(3)
  })
  it('rejects impossible or reversed dates and ignores unsupported status values', () => {
    expect(results(periods, { from: '2027-02-29' }).error).toBe('invalidDates')
    expect(results(periods, { to: ['2027-03-21', '2027-03-29'] }).error).toBe('invalidDates')
    expect(results(periods, { from: '2027-03-02', to: '2027-03-01' }).error).toBe('reversedDates')
    expect(results(periods, { status: 'unknown' }).filtered).toBe(false)
  })
  it('retains the filters across periods and pages, including older visits', () => {
    const many = {
      upcoming: [],
      past: Array.from({ length: 56 }, (_, i) => visit(i, 'completed', '2026-08-01T13:00:00Z')),
    }
    const r = results(many, {
      page: '3',
      status: 'completed',
      from: '2026-07-01',
      to: '2026-08-01',
    })
    expect(r.bookings.at(-1)?.id).toBe(55)
    expect(r.counts.past).toBe(56)
    expect(r.totalPages).toBe(3)
    expect(r.links.past).toBe('/account?period=past&status=completed&from=2026-07-01&to=2026-08-01')
    expect(results(many, { page: '45' }).page).toBe(1)
  })
})
