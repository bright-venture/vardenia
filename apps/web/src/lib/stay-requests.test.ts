import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))
const remind = vi.fn(async (_args: unknown) => 1)
vi.mock('./booking-email', () => ({ remindVenueOfRequest: (args: unknown) => remind(args) }))

const { chaseStayRequests, STAY_RELEASE_HOURS, STAY_REMINDER_HOURS } =
  await import('./stay-requests')

const NOW = new Date('2026-12-10T12:00:00.000Z')
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString()

function harness({
  hotels = [{ id: 7, name: 'Cedar Hotel' }],
  overdue = [] as { id: number }[],
  waiting = [] as Record<string, unknown>[],
  answered = [] as number[],
} = {}) {
  const finds: { collection: string; where: unknown }[] = []
  const updates: { where: unknown; data: Record<string, unknown>; context?: unknown }[] = []
  let bookingFinds = 0
  const payload = {
    find: vi.fn(async (args: { collection: string; where: unknown }) => {
      finds.push(args)
      if (args.collection === 'businesses') return { docs: hotels }
      bookingFinds += 1
      return { docs: bookingFinds === 1 ? overdue : waiting }
    }),
    update: vi.fn(
      async (args: { where: unknown; data: Record<string, unknown>; context?: unknown }) => {
        updates.push(args)
        const id = Number(/"id":\{"equals":(\d+)\}/.exec(JSON.stringify(args.where))?.[1])
        return { docs: answered.includes(id) ? [] : [{ id }], errors: [] }
      },
    ),
  } as unknown as Payload
  return { payload, finds, updates }
}

const waitingBooking = {
  id: 3,
  business: 7,
  createdAt: hoursAgo(25),
  start: '2026-12-20T13:00:00.000Z',
  end: '2026-12-22T09:00:00.000Z',
  partySize: 2,
  reference: 'VD-1',
  roomType: '1 × Deluxe Twin',
  customer: { id: 5, name: 'Sam' },
}

describe('chaseStayRequests', () => {
  it('uses 24 and 48 hours', () => {
    expect(STAY_REMINDER_HOURS).toBe(24)
    expect(STAY_RELEASE_HOURS).toBe(48)
  })

  it('does nothing when there are no hotels', async () => {
    const h = harness({ hotels: [] })
    expect(await chaseStayRequests(h.payload, NOW)).toEqual({ reminded: 0, released: 0, failed: 0 })
    expect(h.finds).toHaveLength(1)
  })

  it('leaves guest houses to their own 24-hour decline', async () => {
    const h = harness({
      hotels: [
        { id: 8, name: 'Hotel and chalets', subcategories: ['hotels', 'getaways'] },
      ] as never,
    })
    expect(await chaseStayRequests(h.payload, NOW)).toEqual({ reminded: 0, released: 0, failed: 0 })
    expect(h.finds).toHaveLength(1)
  })

  it('only looks at hotels, and only at requests whose start is ahead', async () => {
    const h = harness()
    await chaseStayRequests(h.payload, NOW)
    expect(h.finds[0]).toMatchObject({
      collection: 'businesses',
      where: { subcategories: { in: ['hotels'] } },
    })
    const where = JSON.stringify(h.finds[1]?.where)
    expect(where).toContain('"status":{"equals":"pending"}')
    expect(where).toContain('"business":{"in":[7]}')
    expect(where).toContain('"start":{"greater_than":"2026-12-10T12:00:00.000Z"}')
    expect(where).toContain(`"createdAt":{"less_than_equal":"${hoursAgo(48)}"}`)
  })

  it('declines a request after 48 hours as an automatic decline, only if still pending', async () => {
    const h = harness({ overdue: [{ id: 9 }] })
    const result = await chaseStayRequests(h.payload, NOW)
    expect(result.released).toBe(1)
    expect(h.updates[0]).toMatchObject({
      data: { status: 'cancelled' },
      context: { autoDeclined: true },
    })
    expect(JSON.stringify(h.updates[0]?.where)).toContain('"status":{"equals":"pending"}')
  })

  it('does not count a request the venue answered in between', async () => {
    const h = harness({ overdue: [{ id: 9 }], answered: [9] })
    expect((await chaseStayRequests(h.payload, NOW)).released).toBe(0)
  })

  it('reminds the venue once, 24 hours in, marking it before it sends', async () => {
    const h = harness({ waiting: [waitingBooking] })
    const result = await chaseStayRequests(h.payload, NOW)
    expect(result.reminded).toBe(1)
    expect(JSON.stringify(h.finds[2]?.where)).toContain('"ownerRemindedAt":{"exists":false}')
    expect(h.updates[0]?.data).toEqual({ ownerRemindedAt: NOW.toISOString() })
    expect(remind).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 7,
        businessName: 'Cedar Hotel',
        guestName: 'Sam',
        reference: 'VD-1',
        releaseAt: new Date(new Date(waitingBooking.createdAt).getTime() + 48 * 3_600_000),
      }),
    )
  })

  it('sends no reminder when the request was answered or already marked', async () => {
    remind.mockClear()
    const h = harness({ waiting: [waitingBooking], answered: [3] })
    expect((await chaseStayRequests(h.payload, NOW)).reminded).toBe(0)
    expect(remind).not.toHaveBeenCalled()
  })
})
