import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { restaurantInterval } from '@vardenia/core'
import { createBooking } from './booking-service'
import { unavailableMessage } from './availability'
import { beirutInstant } from './beirut'
import { restaurantSessionsAround } from './restaurant-booking'

/**
 * A restaurant request through the booking service (Task 4, 4 December 2026):
 * the server works out the end from the opening session and the listing's
 * duration rule, ignores any end the client sent, and counts no capacity.
 * December, so Beirut is UTC+2; 2026-12-15 is a Tuesday.
 */

const NOW = new Date('2026-12-10T08:00:00Z')
const at = (date: string, time: string) => beirutInstant(date, time)!
const START = at('2026-12-15', '20:00')

const openingHours = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].flatMap((day) => [
  { day, opens: '12:00', closes: '16:00' },
  { day, opens: '19:00', closes: '23:00' },
])

const restaurant = (
  booking: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
) => ({
  id: 7,
  name: 'Em Sherif',
  _status: 'published',
  subcategories: ['restaurants'],
  openingHours,
  booking: { enabled: true, capacity: 1, leadTimeMinutes: 0, ...booking },
  ...extra,
})

/** A store: every create is kept, and every bookings lookup returns them all. */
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
  return { payload, create, find, rows }
}

const request = (over: Record<string, unknown> = {}) => ({
  business: 7,
  start: START.toISOString(),
  partySize: 2,
  locale: 'en' as const,
  ...over,
})

const created = (create: ReturnType<typeof vi.fn>, n = 0) =>
  (create.mock.calls[n] as unknown as [{ data: Record<string, unknown> }])[0].data

describe('createBooking at a restaurant: the end is the server’s', () => {
  it('books a request with no end, ending where restaurantInterval says', async () => {
    const h = harness(restaurant())
    const outcome = await createBooking({
      payload: h.payload,
      request: request(),
      customerId: 5,
      now: NOW,
    })
    const expected = restaurantInterval({
      start: START,
      sessions: restaurantSessionsAround(openingHours as never, START),
      mode: null,
    })!
    expect(outcome).toMatchObject({
      ok: true,
      start: expected.start.toISOString(),
      end: expected.end.toISOString(),
    })
    expect(created(h.create)).toMatchObject({
      start: START.toISOString(),
      end: at('2026-12-15', '22:00').toISOString(),
    })
  })

  it("ends at the session close in 'open' mode", async () => {
    const h = harness(restaurant({ durationMode: 'open' }))
    await createBooking({ payload: h.payload, request: request(), customerId: 5, now: NOW })
    expect(created(h.create).end).toBe(at('2026-12-15', '23:00').toISOString())
  })

  it("stores the listing's duration tag on the booking (Task 8)", async () => {
    const open = harness(restaurant({ durationMode: 'open' }))
    await createBooking({ payload: open.payload, request: request(), customerId: 5, now: NOW })
    expect(created(open.create).durationMode).toBe('open')
    const twoH = harness(restaurant({ durationMode: '2h' }))
    await createBooking({ payload: twoH.payload, request: request(), customerId: 5, now: NOW })
    expect(created(twoH.create).durationMode).toBe('2h')
    const unset = harness(restaurant())
    await createBooking({ payload: unset.payload, request: request(), customerId: 5, now: NOW })
    expect(created(unset.create).durationMode).toBe('2h')
  })

  it('returns the duration tag on the outcome, for the emails (final review)', async () => {
    const open = harness(restaurant({ durationMode: 'open' }))
    expect(
      await createBooking({ payload: open.payload, request: request(), customerId: 5, now: NOW }),
    ).toMatchObject({ ok: true, durationMode: 'open' })
    const unset = harness(restaurant())
    expect(
      await createBooking({ payload: unset.payload, request: request(), customerId: 5, now: NOW }),
    ).toMatchObject({ ok: true, durationMode: '2h' })
  })

  it('ignores an end sent by the client', async () => {
    const h = harness(restaurant())
    const outcome = await createBooking({
      payload: h.payload,
      request: request({ end: at('2026-12-16', '03:00').toISOString() }),
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toMatchObject({ ok: true, end: at('2026-12-15', '22:00').toISOString() })
    expect(created(h.create).end).toBe(at('2026-12-15', '22:00').toISOString())
  })

  it('writes a pending booking: the status placeholder the guard turns into the listing’s choice', async () => {
    const h = harness(restaurant({ autoConfirm: false }))
    await createBooking({ payload: h.payload, request: request(), customerId: 5, now: NOW })
    expect(created(h.create).status).toBe('pending')
  })

  it('counts no capacity: capacity 1, five requests for the same time all go through', async () => {
    const h = harness(restaurant({ capacity: 1 }))
    for (let i = 0; i < 5; i++) {
      expect(
        await createBooking({ payload: h.payload, request: request(), customerId: 5, now: NOW }),
      ).toMatchObject({ ok: true })
    }
    expect(h.rows).toHaveLength(5)
    // No overlap lookup was made: the bookings collection is never read.
    expect(h.find.mock.calls.some(([args]) => args.collection === 'bookings')).toBe(false)
  })

  it('counts no capacity per seating area either, and stores the area', async () => {
    const areas = [{ id: 'b', setting: 'outdoor', smoking: true, tables: 1 }]
    const h = harness(restaurant({}, { seatingAreas: areas }))
    for (let i = 0; i < 3; i++) {
      expect(
        await createBooking({
          payload: h.payload,
          request: request({ area: 'outdoor-smoking' }),
          customerId: 5,
          now: NOW,
        }),
      ).toMatchObject({ ok: true })
    }
    expect(h.rows.map((row) => row.area)).toEqual([
      'outdoor-smoking',
      'outdoor-smoking',
      'outdoor-smoking',
    ])
  })

  it('refuses 16:30, between sessions, and writes nothing', async () => {
    const h = harness(restaurant())
    const outcome = await createBooking({
      payload: h.payload,
      request: request({ start: at('2026-12-15', '16:30').toISOString() }),
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toEqual({
      ok: false,
      code: 'unavailable',
      message: unavailableMessage('closed'),
    })
    expect(h.create).not.toHaveBeenCalled()
  })

  it('refuses a new request when bookings are switched off', async () => {
    const h = harness(restaurant({ enabled: false }))
    const outcome = await createBooking({
      payload: h.payload,
      request: request(),
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toEqual({
      ok: false,
      code: 'unavailable',
      message: unavailableMessage('bookings-disabled'),
    })
    expect(h.create).not.toHaveBeenCalled()
  })

  it('keeps the per-guest limit: a sixth waiting request is refused', async () => {
    const h = harness(restaurant())
    // Five waiting, five upcoming in all.
    ;(h.payload.count as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      totalDocs: 5,
    }))
    const outcome = await createBooking({
      payload: h.payload,
      request: request(),
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toMatchObject({ ok: false, code: 'rate-limited' })
    expect(h.create).not.toHaveBeenCalled()
  })
})

describe('createBooking without an end, at a place that is not a restaurant', () => {
  const noEnd = { business: 7, start: START.toISOString(), partySize: 2, locale: 'en' as const }

  it('is refused as invalid at a hotel', async () => {
    const h = harness({ ...restaurant(), subcategories: ['hotels'] })
    const outcome = await createBooking({
      payload: h.payload,
      request: noEnd,
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toMatchObject({ ok: false, code: 'invalid' })
    expect(h.create).not.toHaveBeenCalled()
  })

  it('is refused as invalid at a guest house, even one also filed as a restaurant', async () => {
    for (const subcategories of [['getaways'], ['restaurants', 'getaways']]) {
      const h = harness({ ...restaurant(), subcategories })
      const outcome = await createBooking({
        payload: h.payload,
        request: noEnd,
        customerId: 5,
        now: NOW,
      })
      expect(outcome, subcategories.join()).toMatchObject({ ok: false, code: 'invalid' })
      expect(h.create).not.toHaveBeenCalled()
    }
  })

  it('is refused as invalid for room lines, even at a hotel also filed as a restaurant', async () => {
    const h = harness({ ...restaurant(), subcategories: ['hotels', 'restaurants'] })
    const outcome = await createBooking({
      payload: h.payload,
      request: { ...noEnd, rooms: [{ roomType: 1, count: 1 }] },
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toMatchObject({ ok: false, code: 'invalid' })
    expect(h.create).not.toHaveBeenCalled()
  })
})

/** The cancellation notice, for the confirmation email (Task 7, B10). */
describe('createBooking at a restaurant: the cancellation notice', () => {
  it('returns the listing’s notice with the booking', async () => {
    const h = harness(restaurant({ cancellationNoticeHours: 2 }))
    const outcome = await createBooking({
      payload: h.payload,
      request: request(),
      customerId: 5,
      now: NOW,
    })
    expect(outcome).toMatchObject({ ok: true, cancelNoticeHours: 2 })
  })

  it('returns none when it is empty or 0', async () => {
    for (const notice of [0, null]) {
      const h = harness(restaurant({ cancellationNoticeHours: notice }))
      const outcome = await createBooking({
        payload: h.payload,
        request: request(),
        customerId: 5,
        now: NOW,
      })
      expect(outcome.ok && 'cancelNoticeHours' in outcome).toBe(false)
    }
  })
})
