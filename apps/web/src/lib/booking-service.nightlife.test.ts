import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { createBooking } from './booking-service'
import { unavailableMessage } from './availability'
import { beirutInstant } from './beirut'

/**
 * A nightlife table request through the booking service (17 December 2026):
 * the restaurant rules (no capacity, the server's end), plus the venue's table
 * type, package, extra and rules; the price is the server's own. December, so
 * Beirut is UTC+2; 2026-12-18 is a Friday.
 */

const NOW = new Date('2026-12-10T08:00:00Z')
const at = (date: string, time: string) => beirutInstant(date, time)!
const START = at('2026-12-18', '22:00')

const bar = (over: Record<string, unknown> = {}) => ({
  id: 9,
  name: 'The Harbor Room',
  _status: 'published',
  subcategories: ['nightlife'],
  openingHours: [
    { day: 'fri', opens: '21:00', closes: '03:00' },
    { day: 'sat', opens: '21:00', closes: '03:00' },
  ],
  booking: { enabled: true, capacity: 1, leadTimeMinutes: 0 },
  visit: {
    eventNights: [{ id: 'n1', name: 'Oriental Fridays', type: 'oriental-night', day: 'fri' }],
  },
  nightlife: {
    tableTypes: [{ id: 't1', name: 'Lounge seating', minSeats: 2, maxSeats: 4 }],
    packages: [
      { id: 'p1', name: 'Prosecco for Two', price: 30, unit: 'per-table', active: true },
      { id: 'p2', name: 'Open Bar', price: 45, unit: 'per-guest', active: true },
    ],
    extras: [{ id: 'e1', name: 'Birthday cake', price: 10, unit: 'each', active: true }],
    rules: { minAge: 18, dressCode: 'Smart casual' },
  },
  ...over,
})

const harness = (business: Record<string, unknown>) => {
  const rows: Record<string, unknown>[] = []
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
    const row = { id: rows.length + 1, reference: `REF${rows.length + 1}`, ...data }
    rows.push(row)
    return row
  })
  const find = vi.fn(async (args: { collection: string }) =>
    args.collection === 'bookings'
      ? { docs: [...rows], totalDocs: rows.length }
      : { docs: [], totalDocs: 0 },
  )
  const payload = {
    findByID: vi.fn(async () => business),
    find,
    count: vi.fn(async () => ({ totalDocs: 0 })),
    create,
  } as unknown as Payload
  return { payload, create, rows }
}

const request = (over: Record<string, unknown> = {}) => ({
  business: 9,
  start: START.toISOString(),
  partySize: 2,
  locale: 'en' as const,
  tableType: 't1',
  rulesAccepted: true,
  ...over,
})
const book = (h: ReturnType<typeof harness>, over: Record<string, unknown> = {}) =>
  createBooking({ payload: h.payload, request: request(over) as never, customerId: 5, now: NOW })
const data = (h: ReturnType<typeof harness>, n = 0) => h.create.mock.calls[n]![0].data

describe('createBooking at a nightlife venue', () => {
  it('books table only: no price, no estimate, event and table remembered', async () => {
    const h = harness(bar())
    const out = await book(h)
    expect(out.ok).toBe(true)
    const d = data(h)
    expect(d.price).toBeUndefined()
    expect(d.guestAmount).toBeUndefined()
    expect(d.end).toBe(at('2026-12-19', '00:00').toISOString())
    expect(d.nightlife).toMatchObject({
      eventName: 'Oriental Fridays',
      eventType: 'oriental-night',
      tableTypeId: 't1',
      tableTypeName: 'Lounge seating',
    })
    expect((d.nightlife as Record<string, unknown>).rulesAcceptedAt).toBeTruthy()
  })

  it('stores the package price lines and copies the total to the guest estimate', async () => {
    const h = harness(bar())
    const out = await book(h, { packageId: 'p2', extraId: 'e1', partySize: 4 })
    expect(out.ok && out.total).toBe(190)
    const d = data(h)
    expect(d.price).toMatchObject({ total: 190, currency: 'USD' })
    expect((d.price as Record<string, unknown>).lines).toHaveLength(2)
    expect(d.guestAmount).toBe(190)
    expect(d.nightlife).toMatchObject({ packageId: 'p2', extraId: 'e1' })
  })

  it('keeps a smoking request only where the venue has a smoking section', async () => {
    const without = harness(bar())
    await book(without, { smoking: true })
    expect(data(without).nightlife).not.toHaveProperty('smoking')
    const business = bar()
    Object.assign(business.nightlife, { smokingSection: true })
    const having = harness(business)
    await book(having, { smoking: true })
    expect(data(having).nightlife).toHaveProperty('smoking', true)
  })

  it('ignores a total or price sent by the client', async () => {
    const h = harness(bar())
    await book(h, { packageId: 'p1', total: 1, price: { total: 1 }, guestAmount: 1 })
    expect(data(h).price).toHaveProperty('total', 30)
    expect(data(h).guestAmount).toBe(30)
  })

  it('keeps the price it was booked at when the venue changes it later', async () => {
    const business = bar()
    const h = harness(business)
    await book(h, { packageId: 'p1' })
    business.nightlife.packages[0]!.price = 99
    expect(data(h).price).toHaveProperty('total', 30)
    expect(h.rows[0]!.guestAmount).toBe(30)
  })

  it('counts no capacity: two overlapping requests are both written', async () => {
    const h = harness(bar())
    expect((await book(h)).ok).toBe(true)
    expect((await book(h)).ok).toBe(true)
    expect(h.create).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['package-unknown', { packageId: 'zzz' }],
    ['extra-unknown', { extraId: 'zzz' }],
    ['table-type-unknown', { tableType: 'zzz' }],
    ['party-outside-seats', { partySize: 9 }],
    ['rules-not-accepted', { rulesAccepted: false }],
  ] as const)('refuses %s with the matching sentence and writes nothing', async (reason, over) => {
    const h = harness(bar())
    const out = await book(h, over)
    expect(out).toMatchObject({ ok: false, message: unavailableMessage(reason, 'en') })
    expect(out).toMatchObject({ ok: false, code: 'invalid' })
    expect(h.create).not.toHaveBeenCalled()
  })

  it('refuses a closed event night', async () => {
    const business = bar({
      visit: { eventNights: [{ id: 'n1', name: 'Fridays', day: 'fri', closed: true }] },
    })
    const h = harness(business)
    const out = await book(h)
    expect(out).toMatchObject({ ok: false, message: unavailableMessage('night-closed', 'en') })
  })

  it('books a normal night when there is no event', async () => {
    const h = harness(bar())
    const out = await book(h, { start: at('2026-12-19', '22:00').toISOString() })
    expect(out.ok).toBe(true)
    expect((data(h).nightlife as Record<string, unknown>).eventName).toBeUndefined()
  })

  it('books a venue with no setup at all as table only', async () => {
    const h = harness(bar({ nightlife: undefined, visit: undefined }))
    const out = await book(h, { tableType: undefined, rulesAccepted: undefined })
    expect(out.ok).toBe(true)
    expect(data(h).price).toBeUndefined()
  })

  it('leaves a restaurant that is not nightlife on the restaurant path', async () => {
    const h = harness(bar({ subcategories: ['restaurants'] }))
    const out = await book(h, { packageId: 'zzz' })
    expect(out.ok).toBe(true)
    expect(data(h).nightlife).toBeUndefined()
  })

  it('hands the venue email its rows: night, table, package lines, occasion', async () => {
    const h = harness(bar())
    const out = await book(h, {
      packageId: 'p2',
      extraId: 'e1',
      partySize: 4,
      occasion: 'Birthday',
    })
    expect(out.ok && out.venueDetails).toEqual(
      expect.arrayContaining([
        ['Night', 'Oriental Fridays'],
        ['Occasion', 'Birthday'],
      ]),
    )
    expect(out.ok && out.venueDetails?.some(([label]) => label === 'Table')).toBe(true)
  })

  it('gives a restaurant outcome no venue rows', async () => {
    const h = harness(bar({ subcategories: ['restaurants'] }))
    const out = await book(h)
    expect(out.ok && 'venueDetails' in out).toBe(false)
  })
})
