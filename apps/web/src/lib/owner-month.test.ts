import { describe, expect, it } from 'vitest'
import { monthSoFar, type MonthBooking } from './owner-month'

const now = new Date('2026-12-15T15:00:00Z')

const done = (over: Partial<MonthBooking> = {}): MonthBooking => ({
  id: 3,
  reference: '7SN2C6AN',
  start: '2026-12-15T13:09:00Z',
  end: '2026-12-15T15:09:00Z',
  partySize: 2,
  status: 'completed',
  amount: 20,
  guest: 'Kitty T.',
  ...over,
})

// The clock a little later, so the visit above has ended.
const later = new Date('2026-12-15T16:00:00Z')

describe('monthSoFar', () => {
  it('lists a completed visit with its commission and a total', () => {
    const month = monthSoFar([done()], { rate: 10, waivedUntil: null }, later)
    expect(month.period).toBe('2026-12')
    expect(month.lines).toHaveLength(1)
    expect(month.lines[0]).toMatchObject({
      reference: '7SN2C6AN',
      base: 20,
      amount: 2,
      guest: 'Kitty T.',
    })
    expect(month.total).toBe(2)
    expect(month.awaitingAmount).toBe(0)
  })

  it('leaves out what a statement would not bill', () => {
    const month = monthSoFar(
      [
        done({ id: 1, status: 'cancelled' }),
        done({ id: 2, status: 'pending' }),
        done({ id: 4, end: '2026-11-30T20:00:00Z', start: '2026-11-30T18:00:00Z' }),
        done({ id: 5, problemReportedAt: '2026-12-15T15:30:00Z' }),
      ],
      { rate: 10, waivedUntil: null },
      later,
    )
    expect(month.lines).toHaveLength(0)
    expect(month.total).toBe(0)
  })

  it('leaves out a visit inside a waiver', () => {
    const month = monthSoFar([done()], { rate: 10, waivedUntil: '2027-01-01' }, later)
    expect(month.lines).toHaveLength(0)
  })

  it('counts a completed visit with no amount as waiting, not as a line', () => {
    const month = monthSoFar([done({ amount: null })], { rate: 10, waivedUntil: null }, later)
    expect(month.lines).toHaveLength(0)
    expect(month.awaitingAmount).toBe(1)
  })

  it('returns nothing when the venue has no rate', () => {
    expect(monthSoFar([done()], null, later).lines).toHaveLength(0)
  })

  it('keeps a running total in cents without float drift', () => {
    const month = monthSoFar(
      [done({ id: 1, amount: 10.1 }), done({ id: 2, amount: 10.2 }), done({ id: 3, amount: 10.3 })],
      { rate: 10, waivedUntil: null },
      later,
    )
    expect(month.total).toBeCloseTo(3.06, 10)
  })
})
