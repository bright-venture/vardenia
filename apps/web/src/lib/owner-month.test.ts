import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { guestAmountsFor, monthBookingsWhere, monthSoFar, type MonthBooking } from './owner-month'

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

  it('bills what the statement bills after staff decided: the guest came, or the venue was right', () => {
    const month = monthSoFar(
      [
        // The venue marked a no-show, the guest said they came, staff sided with the guest.
        done({
          id: 4,
          reference: 'PDEX15T2',
          status: 'no-show',
          amount: null,
          guestAmount: 20,
          guestAnswer: 'came',
          attendanceVerdict: 'guest',
        }),
        // A reported problem that staff have settled in the guest's favour.
        done({
          id: 7,
          reference: 'B22AFSSN',
          amount: 10,
          guestAnswer: 'came',
          attendanceVerdict: 'guest',
          problemReportedAt: '2026-12-15T15:30:00Z',
        }),
        // A reported problem that staff settled for the venue.
        done({ id: 3, attendanceVerdict: 'venue', problemReportedAt: '2026-12-15T15:30:00Z' }),
      ],
      { rate: 10, waivedUntil: null },
      later,
    )
    expect(month.lines.map((line) => [line.reference, line.amount])).toEqual([
      ['7SN2C6AN', 2],
      ['B22AFSSN', 1],
      ['PDEX15T2', 2],
    ])
    expect(month.total).toBe(5)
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

describe('monthBookingsWhere', () => {
  const from = new Date('2026-11-30T22:00:00.000Z')
  const to = new Date('2026-12-31T22:00:00.000Z')

  it('takes what a statement draws from: the visit as marked, or as staff decided for the guest', () => {
    expect(monthBookingsWhere(11, from, to)).toEqual({
      and: [
        { business: { equals: 11 } },
        { end: { greater_than_equal: '2026-11-30T22:00:00.000Z' } },
        // Up to the end of the month, not up to now: a visit already completed
        // that ends later today is on the statement too.
        { end: { less_than: '2026-12-31T22:00:00.000Z' } },
        {
          or: [
            { status: { in: ['confirmed', 'completed'] } },
            { attendanceVerdict: { equals: 'guest' } },
          ],
        },
      ],
    })
  })
})

describe('guestAmountsFor', () => {
  it("reads only the guest's own figure, for just these bookings, past the staff-only field rule", async () => {
    const find = vi.fn(async () => ({
      docs: [
        { id: 4, guestAmount: 20 },
        { id: 9, guestAmount: null },
      ],
    }))
    const amounts = await guestAmountsFor({ find } as unknown as Payload, [4, 9])

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'bookings',
        where: { id: { in: [4, 9] } },
        select: { guestAmount: true },
        overrideAccess: true,
      }),
    )
    expect(amounts.get('4')).toBe(20)
    expect(amounts.has('9')).toBe(false)
  })

  it('reads nothing for no bookings', async () => {
    const find = vi.fn()
    expect((await guestAmountsFor({ find } as unknown as Payload, [])).size).toBe(0)
    expect(find).not.toHaveBeenCalled()
  })
})
