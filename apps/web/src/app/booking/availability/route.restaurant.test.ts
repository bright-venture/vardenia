import { describe, expect, it, vi } from 'vitest'

vi.mock('payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('payload')>()),
  getPayload: vi.fn(),
}))
vi.mock('../../../payload.config', () => ({ default: {} }))
vi.mock('../../../lib/rate-limit', () => ({
  withRateLimit: (handler: (request: Request) => Promise<Response>) => handler,
}))

const { GET } = await import('./route')
const { getPayload } = await import('payload')
const { beirutInstant } = await import('../../../lib/beirut')

/**
 * /booking/availability at a restaurant (Task 4, 4 December 2026): the same
 * answer the booking service would give - no capacity, never "fully booked",
 * every seating area available while the time itself is bookable.
 */

const DAY = 86_400_000
/** A Tuesday a few days ahead, so the test stays in the future. */
const tuesday = (() => {
  for (let i = 3; i < 10; i++) {
    const date = new Date(Date.now() + i * DAY).toISOString().slice(0, 10)
    if (new Date(`${date}T12:00:00Z`).getUTCDay() === 2) return date
  }
  throw new Error('no Tuesday')
})()
const at = (time: string) => beirutInstant(tuesday, time)!

const openingHours = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].flatMap((day) => [
  { day, opens: '12:00', closes: '16:00' },
  { day, opens: '19:00', closes: '23:00' },
])
const twoAreas = [
  { id: 'a', setting: 'indoor', smoking: false, tables: 1, label: 'Hall' },
  { id: 'b', setting: 'outdoor', smoking: true, tables: 1 },
]
const restaurant = (seatingAreas: unknown[] = [], booking: Record<string, unknown> = {}) => ({
  id: 7,
  _status: 'published',
  subcategories: ['restaurants'],
  openingHours,
  booking: { enabled: true, capacity: 1, leadTimeMinutes: 0, ...booking },
  seatingAreas,
})

/** Ten bookings at 20:00 in every area: far past any capacity or table count. */
const crowd = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1,
  status: 'confirmed',
  area: [null, 'indoor', 'outdoor-smoking'][i % 3],
  start: at('20:00').toISOString(),
  end: at('22:00').toISOString(),
}))

const ask = async (business: Record<string, unknown>, params: Record<string, string> = {}) => {
  vi.mocked(getPayload).mockResolvedValue({
    findByID: vi.fn(async () => business),
    find: vi.fn(async (args: { collection: string }) =>
      args.collection === 'bookings' ? { docs: crowd } : { docs: [] },
    ),
  } as never)
  const url = new URL('http://x/booking/availability')
  url.searchParams.set('business', '7')
  url.searchParams.set('start', (params.start as string) ?? at('20:00').toISOString())
  url.searchParams.set('end', at('22:00').toISOString())
  url.searchParams.set('partySize', '2')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  const response = await (GET as unknown as (request: Request) => Promise<Response>)(
    new Request(url),
  )
  return (await response.json()) as Record<string, unknown>
}

describe('availability at a restaurant: no capacity', () => {
  it('is free with many bookings at the time, without areas', async () => {
    expect(await ask(restaurant())).toEqual({ ok: true })
  })

  it('lists every area as available, however many bookings each holds', async () => {
    const body = await ask(restaurant(twoAreas))
    expect(body).toEqual({
      ok: true,
      areas: [
        {
          area: 'indoor',
          kind: 'indoor',
          setting: 'indoor',
          smoking: false,
          label: 'Hall',
          ok: true,
        },
        {
          area: 'outdoor-smoking',
          kind: 'outdoor-smoking',
          setting: 'outdoor',
          smoking: true,
          label: null,
          ok: true,
        },
      ],
    })
  })

  it('answers the area asked for as available', async () => {
    expect(await ask(restaurant(twoAreas), { area: 'outdoor-smoking' })).toMatchObject({
      ok: true,
    })
    expect(await ask(restaurant(twoAreas), { area: 'outdoor' })).toMatchObject({
      ok: false,
      reason: 'area-unknown',
    })
  })

  it('still refuses a time between sessions, for every area', async () => {
    const body = await ask(restaurant(twoAreas), { start: at('16:30').toISOString() })
    expect(body).toMatchObject({ ok: false, reason: 'closed' })
    expect(
      (body.areas as { ok: boolean; reason: string }[]).every((a) => a.reason === 'closed'),
    ).toBe(true)
  })

  it('still applies the general rules', async () => {
    expect(await ask(restaurant([], { maxPartySize: 1 }))).toMatchObject({
      ok: false,
      reason: 'party-too-large',
    })
  })
})
