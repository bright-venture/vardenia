import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'

/**
 * A nightlife booking in the booking guard (17 December 2026): like a
 * restaurant table - no capacity, the end is the server's - and refused for a
 * kind that does not book.
 */
vi.mock('../lib/booking-lock', () => ({ lockBookingSlots: vi.fn(async () => {}) }))

const { guardBookingWrite } = await import('./guardBookingWrite')
const { beirutInstant } = await import('../lib/beirut')

type Args = Parameters<CollectionBeforeValidateHook>[0]

const customer = { id: 5, collection: 'customers' }

const DAY = 86_400_000
const friday = (() => {
  for (let i = 3; i < 10; i++) {
    const date = new Date(Date.now() + i * DAY).toISOString().slice(0, 10)
    if (new Date(`${date}T12:00:00Z`).getUTCDay() === 5) return date
  }
  throw new Error('no Friday')
})()
const at = (time: string) => beirutInstant(friday, time)!.toISOString()

const bar = (booking: Record<string, unknown> = {}) => ({
  id: 9,
  subcategories: ['nightlife'],
  openingHours: [{ day: 'fri', opens: '21:00', closes: '03:00' }],
  booking: { enabled: true, capacity: 1, leadTimeMinutes: 0, ...booking },
})

/** Three bookings already at 22:00: more than the listing's capacity of 1. */
const full = [1, 2, 3].map((id) => ({
  id,
  status: 'confirmed',
  area: null,
  start: at('22:00'),
  end: at('23:59'),
}))

const create = (
  opts: { data?: Record<string, unknown>; business?: Record<string, unknown> } = {},
) => {
  const find = vi.fn(async (args: { collection: string }) =>
    args.collection === 'bookings' ? { docs: full } : { docs: [] },
  )
  return {
    find,
    result: guardBookingWrite({
      data: { business: 9, customer: 5, partySize: 2, start: at('22:00'), ...opts.data },
      req: {
        user: customer,
        payload: { findByID: async () => opts.business ?? bar(), find },
      },
      operation: 'create',
    } as unknown as Args),
  }
}

describe('a new nightlife booking in the guard', () => {
  it('counts no capacity and is pending', async () => {
    const { result, find } = create()
    await expect(result).resolves.toMatchObject({ status: 'pending' })
    const overlap = find.mock.calls.find(
      ([args]) =>
        (args as { collection: string }).collection === 'bookings' &&
        JSON.stringify((args as { where?: unknown }).where).includes('roomCount'),
    )
    expect(overlap).toBeUndefined()
  })

  it('sets the end itself for a customer, whatever end was sent', async () => {
    const twoHours = new Date(
      beirutInstant(friday, '22:00')!.getTime() + 2 * 3600_000,
    ).toISOString()
    await expect(create().result).resolves.toMatchObject({ end: twoHours })
    await expect(create({ data: { end: at('23:00') } }).result).resolves.toMatchObject({
      end: twoHours,
    })
  })

  it('refuses a start outside the opening sessions', async () => {
    await expect(create({ data: { start: at('15:00') } }).result).rejects.toThrow()
  })

  it('still refuses a kind that does not book (a cafe)', async () => {
    await expect(
      create({ business: { ...bar(), subcategories: ['cafes'] } }).result,
    ).rejects.toThrow(/does not take bookings/i)
  })
})
