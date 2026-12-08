import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'

/**
 * A restaurant booking in the booking guard (Task 4, 4 December 2026): no
 * capacity, the owner decides, and the end is the server's.
 */
vi.mock('../lib/booking-lock', () => ({ lockBookingSlots: vi.fn(async () => {}) }))

const { guardBookingWrite } = await import('./guardBookingWrite')
const { beirutInstant } = await import('../lib/beirut')

type Args = Parameters<CollectionBeforeValidateHook>[0]

const customer = { id: 5, collection: 'customers' }
const owner = { id: 3, collection: 'business-users' }
const staff = { id: 1, collection: 'users', roles: ['staff'] }

/** A Tuesday evening well ahead, in Beirut. Found from today so it stays in the future. */
const DAY = 86_400_000
const tuesday = (() => {
  for (let i = 3; i < 10; i++) {
    const date = new Date(Date.now() + i * DAY).toISOString().slice(0, 10)
    if (new Date(`${date}T12:00:00Z`).getUTCDay() === 2) return date
  }
  throw new Error('no Tuesday')
})()
const at = (time: string) => beirutInstant(tuesday, time)!.toISOString()

const openingHours = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].flatMap((day) => [
  { day, opens: '12:00', closes: '16:00' },
  { day, opens: '19:00', closes: '23:00' },
])

const restaurant = (
  booking: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
) => ({
  id: 7,
  subcategories: ['restaurants'],
  openingHours,
  booking: { enabled: true, capacity: 1, leadTimeMinutes: 0, ...booking },
  ...extra,
})

/** Bookings already there at 20:00: more than the listing's capacity of 1. */
const full = [1, 2, 3].map((id) => ({
  id,
  status: 'confirmed',
  area: null,
  start: at('20:00'),
  end: at('22:00'),
}))

const create = (opts: {
  data?: Record<string, unknown>
  business?: Record<string, unknown>
  user?: unknown
}) => {
  const find = vi.fn(async (args: { collection: string }) =>
    args.collection === 'bookings' ? { docs: full } : { docs: [] },
  )
  return {
    find,
    result: guardBookingWrite({
      data: { business: 7, customer: 5, partySize: 2, start: at('20:00'), ...opts.data },
      req: {
        user: opts.user ?? customer,
        payload: { findByID: async () => opts.business ?? restaurant(), find },
      },
      operation: 'create',
    } as unknown as Args),
  }
}

describe('a new restaurant booking in the guard', () => {
  it('counts no capacity: three bookings at the time, capacity 1, still taken', async () => {
    const { result, find } = create({ data: { end: at('22:00') } })
    await expect(result).resolves.toMatchObject({ status: 'pending', end: at('22:00') })
    // The capacity count is never asked for (the duplicate lookup may be).
    const overlap = find.mock.calls.find(
      ([args]) =>
        (args as { collection: string }).collection === 'bookings' &&
        JSON.stringify((args as { where?: unknown }).where).includes('roomCount'),
    )
    expect(overlap).toBeUndefined()
  })

  it('is always pending: no booking confirms itself, whatever an old autoConfirm holds', async () => {
    await expect(create({}).result).resolves.toMatchObject({ status: 'pending' })
    await expect(
      create({ business: restaurant({ autoConfirm: true }) }).result,
    ).resolves.toMatchObject({ status: 'pending' })
  })

  it('sets the end itself for a customer: none sent, or another one sent', async () => {
    await expect(create({}).result).resolves.toMatchObject({ end: at('22:00') })
    await expect(create({ data: { end: at('23:59') } }).result).resolves.toMatchObject({
      end: at('22:00'),
    })
    await expect(
      create({ business: restaurant({ durationMode: 'open' }) }).result,
    ).resolves.toMatchObject({ end: at('23:00') })
  })

  it('keeps an end staff entered, and works one out when they left it empty', async () => {
    await expect(create({ user: staff, data: { end: at('23:30') } }).result).resolves.toMatchObject(
      { end: at('23:30') },
    )
    await expect(create({ user: staff }).result).resolves.toMatchObject({ end: at('22:00') })
  })

  it('refuses an end staff entered that is not after the start', async () => {
    const error = await create({ user: staff, data: { end: at('19:30') } }).result.catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/dates do not make sense/i)
  })

  it('refuses 16:30, between sessions', async () => {
    const error = await create({ data: { start: at('16:30') } }).result.catch((e: Error) => e)
    expect((error as Error).message).toMatch(/closed at that time/i)
  })

  it('refuses a new request when bookings are switched off', async () => {
    const error = await create({ business: restaurant({ enabled: false }) }).result.catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/does not take bookings/i)
  })

  it('still requires an area at a restaurant with areas', async () => {
    const areas = [{ id: 'a', setting: 'indoor', smoking: false, tables: 1 }]
    const error = await create({ business: restaurant({}, { seatingAreas: areas }) }).result.catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/choose where you would like to sit/i)
  })
})

describe('an existing restaurant booking', () => {
  const pending = {
    id: 9,
    status: 'pending',
    business: 7,
    customer: 5,
    partySize: 2,
    area: null,
    start: at('20:00'),
    end: at('22:00'),
  }
  const update = (data: Record<string, unknown>, user: unknown, business = restaurant()) =>
    guardBookingWrite({
      data,
      req: {
        user,
        payload: {
          findByID: async () => business,
          find: async (args: { collection: string }) =>
            args.collection === 'bookings' ? { docs: full } : { docs: [] },
        },
      },
      operation: 'update',
      originalDoc: pending,
      context: {},
    } as unknown as Args)

  it('can be confirmed or declined by the owner with bookings switched off', async () => {
    const off = restaurant({ enabled: false })
    await expect(update({ status: 'confirmed' }, owner, off)).resolves.toMatchObject({
      status: 'confirmed',
    })
    await expect(update({ status: 'cancelled' }, owner, off)).resolves.toMatchObject({
      status: 'cancelled',
    })
  })

  it('is moved by staff without a capacity count', async () => {
    await expect(update({ start: at('21:00'), end: at('23:00') }, staff)).resolves.toMatchObject({
      start: at('21:00'),
      end: at('23:00'),
    })
  })

  it('is not moved by staff to start after the end it keeps', async () => {
    // The admin posts the unchanged 22:00 end back with the new start.
    const error = await update({ start: at('22:30'), end: at('22:00') }, staff).catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/dates do not make sense/i)
  })

  it('is not moved by staff into a closed hour', async () => {
    const error = await update({ start: at('17:00'), end: at('19:00') }, staff).catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/closed at that time/i)
  })
})
