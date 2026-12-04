import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { guardBookingWrite } from './guardBookingWrite'

/**
 * When a booking may still be called off.
 *
 * The account page offered "Cancel this booking" under a confirmed table from
 * the previous week, because the button asked what the status was and never what
 * the time was. Hiding the button would have been half a fix: it PATCHes
 * `/api/bookings/:id`, which anybody can send by hand, so the rule has to be
 * here as well as in the component.
 *
 * Only the timing rules are covered here. Who may move a booking to which status
 * is `canActorTransition`, tested in packages/core.
 */

type Args = Parameters<CollectionBeforeValidateHook>[0]

const customer = { id: 5, collection: 'customers' }
const owner = { id: 7, collection: 'business-users' }
const staff = { id: 1, collection: 'users', roles: ['staff'] }

const HOUR = 60 * 60 * 1000
const past = new Date(Date.now() - 24 * HOUR).toISOString()
const future = new Date(Date.now() + 24 * HOUR).toISOString()

const run = (args: {
  data: Record<string, unknown>
  user: unknown
  originalDoc: Record<string, unknown>
  context?: Record<string, unknown>
}) =>
  guardBookingWrite({
    data: args.data,
    // The listing a customer cancel reads its notice from (Task 7): not a
    // restaurant here, so only the timing rules below apply.
    req: {
      user: args.user,
      payload: { findByID: async () => ({ id: 10, subcategories: ['hotels'] }) },
    },
    operation: 'update',
    originalDoc: args.originalDoc,
    context: args.context ?? {},
  } as unknown as Args)

/** A confirmed booking that ended yesterday, unless told otherwise. */
const booking = (over = true) => ({
  status: 'confirmed',
  customer: 5,
  business: 10,
  start: over ? past : future,
  end: over ? past : future,
})

describe('cancelling a booking that is already over', () => {
  it('refuses a customer cancelling a sitting that has ended', async () => {
    await expect(
      run({ data: { status: 'cancelled' }, user: customer, originalDoc: booking(true) }),
    ).rejects.toThrow(/already happened/i)
  })

  it('lets a customer cancel one that has not happened yet', async () => {
    await expect(
      run({ data: { status: 'cancelled' }, user: customer, originalDoc: booking(false) }),
    ).resolves.toBeTruthy()
  })

  /**
   * Voiding a booking after the fact is a venue correcting its own record, which
   * is a different act from a guest changing their mind.
   */
  it('still lets an owner void a booking after the fact', async () => {
    await expect(
      run({ data: { status: 'cancelled' }, user: owner, originalDoc: booking(true) }),
    ).resolves.toBeTruthy()
  })

  it('never limits staff, who repair records', async () => {
    await expect(
      run({ data: { status: 'cancelled' }, user: staff, originalDoc: booking(true) }),
    ).resolves.toBeTruthy()
  })

  /**
   * A write that does not touch the status is not a cancellation, so the clock
   * is irrelevant to it - otherwise a past booking could never be annotated.
   */
  it('leaves an unrelated edit to a past booking alone', async () => {
    await expect(
      run({ data: { notes: 'called ahead' }, user: staff, originalDoc: booking(true) }),
    ).resolves.toBeTruthy()
  })
})

/**
 * Moving a booking. Availability used to be checked on create only, so staff
 * editing the dates of a confirmed booking could double a table silently.
 */
describe('moving an existing booking', () => {
  /** Enough of Payload for the availability check: a listing and no bookings. */
  const payloadWith = (business: Record<string, unknown>) => {
    const calls: string[] = []
    return {
      calls,
      payload: {
        findByID: async () => {
          calls.push('businesses')
          return business
        },
        find: async ({ collection }: { collection: string }) => {
          calls.push(collection)
          return { docs: [] }
        },
      },
    }
  }

  const move = (args: {
    data: Record<string, unknown>
    user: unknown
    originalDoc: Record<string, unknown>
    payload: unknown
  }) =>
    guardBookingWrite({
      data: args.data,
      req: { user: args.user, payload: args.payload },
      operation: 'update',
      originalDoc: args.originalDoc,
    } as unknown as Args)

  const later = new Date(Date.now() + 72 * HOUR).toISOString()

  it('checks the new slot when staff move a confirmed booking', async () => {
    // A listing with bookings switched off: any check that runs must refuse.
    const { payload, calls } = payloadWith({ id: 10, booking: { enabled: false } })
    await expect(
      move({
        data: { start: later, end: later },
        user: staff,
        originalDoc: { ...booking(false), id: 3 },
        payload,
      }),
    ).rejects.toThrow()
    expect(calls).toContain('bookings')
  })

  it('refuses new dates on a booking that has already happened', async () => {
    const { payload, calls } = payloadWith({ id: 10 })
    await expect(
      move({
        data: { partySize: 6 },
        user: staff,
        originalDoc: { ...booking(true), id: 3, status: 'completed', partySize: 2 },
        payload,
      }),
    ).rejects.toThrow('can no longer change')
    expect(calls).toEqual([])
  })

  it('does not run the check for an edit that keeps the slot', async () => {
    const { payload, calls } = payloadWith({ id: 10 })
    const original = { ...booking(false), id: 3, partySize: 2 }
    await expect(
      move({
        data: { start: original.start, partySize: 2, internalNotes: 'x' },
        user: staff,
        originalDoc: original,
        payload,
      }),
    ).resolves.toBeTruthy()
    expect(calls).toEqual([])
  })

  /** Their dates are not writable at all; field access drops the change. */
  it('leaves a guest or venue date change to field access, without querying', async () => {
    const { payload, calls } = payloadWith({ id: 10 })
    for (const user of [customer, owner]) {
      await expect(
        move({
          data: { start: later },
          user,
          originalDoc: { ...booking(false), id: 3 },
          payload,
        }),
      ).resolves.toBeTruthy()
    }
    expect(calls).toEqual([])
  })
})

/**
 * Pools, cafes, nightlife, festivals, historic sites, gyms and malls are listed,
 * never booked. The admin form refuses to switch booking on for them; this is
 * the check that holds when the form is not the way in.
 */
describe('a new booking at a place that is listed only', () => {
  const create = (business: Record<string, unknown>) =>
    guardBookingWrite({
      data: { business: 10, customer: 5, start: future, end: future, partySize: 2 },
      req: {
        user: customer,
        payload: {
          findByID: async () => business,
          find: async () => ({ docs: [] }),
        },
      },
      operation: 'create',
    } as unknown as Args)

  it('is refused, even with booking switched on', async () => {
    await expect(
      create({ id: 10, subcategories: ['cafes'], booking: { enabled: true } }),
    ).rejects.toThrow(/listed only/i)
  })

  it('goes on to the availability check at a bookable place', async () => {
    // Booking is off here, so the availability check refuses it - with its own
    // message, which proves the listed-only check let it through.
    const error = await create({
      id: 10,
      subcategories: ['restaurants'],
      booking: { enabled: false },
    }).catch((e: Error) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).not.toMatch(/listed only/i)
  })
})

/**
 * The automatic decline (lib/booking-expiry) is for requests nobody answered.
 * If the venue accepted one a moment before the sweep wrote, that answer stands.
 */
describe('declining an unanswered request automatically', () => {
  const request = { ...booking(true), status: 'pending' }

  it('declines a request that is still waiting', async () => {
    await expect(
      run({
        data: { status: 'cancelled' },
        user: undefined,
        originalDoc: request,
        context: { autoDeclined: true },
      }),
    ).resolves.toBeTruthy()
  })

  it('never undoes an answer the venue has just given', async () => {
    await expect(
      run({
        data: { status: 'cancelled' },
        user: undefined,
        originalDoc: { ...request, status: 'confirmed' },
        context: { autoDeclined: true },
      }),
    ).rejects.toThrow(/has been answered/i)
  })
})

/**
 * Two changes to the same booking at the same moment. Each save locks the
 * booking's row and reads its status again; the later one sees what the first
 * left and is refused, instead of silently overwriting it.
 */
describe('a status change that races another', () => {
  const pending = { ...booking(false), id: 45, status: 'pending' }

  /** A database whose locked read returns `stored`, recording what was asked. */
  const db = (stored: string | null) => {
    const execute = vi.fn(async () => ({ rows: stored === null ? [] : [{ status: stored }] }))
    return { execute }
  }

  const save = (args: {
    data: Record<string, unknown>
    stored: string | null
    transactionID?: string
    sessionStored?: string
  }) => {
    const plain = db(args.stored)
    const inTransaction = db(args.sessionStored ?? args.stored)
    const promise = guardBookingWrite({
      data: args.data,
      req: {
        user: owner,
        transactionID: args.transactionID,
        payload: {
          db: { drizzle: plain, sessions: { tx1: { db: inTransaction } } },
          find: vi.fn(async () => ({ docs: [] })),
          findByID: vi.fn(async () => null),
        },
      },
      operation: 'update',
      originalDoc: pending,
      context: {},
    } as unknown as Args)
    return { promise, plain, inTransaction }
  }

  it('goes ahead when the booking is still as the saver saw it', async () => {
    const { promise, plain } = save({ data: { status: 'confirmed' }, stored: 'pending' })
    await expect(promise).resolves.toBeTruthy()
    expect(plain.execute).toHaveBeenCalledTimes(1)
  })

  it('refuses when someone changed it a moment ago, saying what it is now', async () => {
    const { promise } = save({ data: { status: 'confirmed' }, stored: 'cancelled' })
    await expect(promise).rejects.toThrow(/changed a moment ago and is now cancelled/)
  })

  it('locks inside the save transaction, so the lock lasts until the write', async () => {
    const { promise, plain, inTransaction } = save({
      data: { status: 'confirmed' },
      stored: 'pending',
      transactionID: 'tx1',
    })
    await expect(promise).resolves.toBeTruthy()
    expect(inTransaction.execute).toHaveBeenCalledTimes(1)
    expect(plain.execute).not.toHaveBeenCalled()
  })

  it('takes no lock when the status is not changing', async () => {
    const { promise, plain } = save({ data: { declineReason: 'Typo fixed' }, stored: 'pending' })
    await expect(promise).resolves.toBeTruthy()
    expect(plain.execute).not.toHaveBeenCalled()
  })
})

/**
 * The guard reads closed dates through the shared, two-sided lookup, so a
 * venue with many future closures still has the one that matters found.
 */
describe('a new booking on a closed day', () => {
  const start = new Date(Date.now() + 48 * HOUR)
  const end = new Date(start.getTime() + 2 * HOUR)
  const day = start.toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' })

  it("is refused, from a lookup bounded to the booking's own days", async () => {
    const find = vi.fn(async (args: { collection: string }) =>
      args.collection === 'closures' ? { docs: [{ startsOn: day, endsOn: day }] } : { docs: [] },
    )
    const error = await guardBookingWrite({
      data: {
        business: 10,
        customer: 5,
        start: start.toISOString(),
        end: end.toISOString(),
        partySize: 2,
      },
      req: {
        user: customer,
        payload: {
          findByID: async () => ({
            id: 10,
            subcategories: ['restaurants'],
            booking: { enabled: true, capacity: 5, maxDurationMinutes: 240 },
          }),
          find,
        },
      },
      operation: 'create',
    } as unknown as Args).catch((e: Error) => e)

    expect((error as Error).message).toMatch(/closed on that date/i)
    const closuresQuery = find.mock.calls.find(
      (call) => (call[0] as { collection: string }).collection === 'closures',
    )?.[0] as unknown as { where: unknown }
    expect(JSON.stringify(closuresQuery.where)).toContain(`"startsOn":{"less_than_equal":"${day}"}`)
    expect(JSON.stringify(closuresQuery.where)).toContain(
      `"endsOn":{"greater_than_equal":"${day}"}`,
    )
  })
})

/**
 * The commission is taken of what the guest spent, so a venue marking a visit
 * done says how much in the same save. Staff close out visits the venue never
 * answered, and are not asked.
 */
describe('marking a visit as done', () => {
  it('refuses a venue that gives no amount', async () => {
    await expect(
      run({ data: { status: 'completed' }, user: owner, originalDoc: booking(true) }),
    ).rejects.toThrow(/what the guest spent/)
  })

  it('lets a venue through with the amount in the same save', async () => {
    await expect(
      run({ data: { status: 'completed', amount: 85 }, user: owner, originalDoc: booking(true) }),
    ).resolves.toBeTruthy()
  })

  it('never asks staff', async () => {
    await expect(
      run({ data: { status: 'completed' }, user: staff, originalDoc: booking(true) }),
    ).resolves.toBeTruthy()
  })
})

/**
 * A guest house, booked whole (Task 6). The guard is the rule for every path
 * that writes a booking, so it refuses what the booking service refuses: a
 * second stay over the same nights, a short stay, too many guests, and rooms.
 */
describe('a new booking at a guest house', () => {
  const DAY = 86_400_000
  const start = new Date(Date.now() + 5 * DAY)
  const getaway = {
    id: 12,
    subcategories: ['getaways'],
    booking: { enabled: true, capacity: 3 },
    stay: { minNights: 2, maxGuests: 6, includedGuests: 2 },
  }

  const create = (data: Record<string, unknown>, existing: Record<string, unknown>[] = []) =>
    guardBookingWrite({
      data: { business: 12, customer: 5, partySize: 2, ...data },
      req: {
        user: customer,
        payload: {
          findByID: async () => getaway,
          find: async (args: { collection: string }) =>
            args.collection === 'bookings' ? { docs: existing } : { docs: [] },
        },
      },
      operation: 'create',
    } as unknown as Args)

  const nights = (n: number, from = start) => ({
    start: from.toISOString(),
    end: new Date(from.getTime() + n * DAY - 4 * HOUR).toISOString(),
  })

  it('lets a free stay through', async () => {
    await expect(create(nights(2))).resolves.toMatchObject({ status: 'pending' })
  })

  it('refuses a second stay over the same nights, though capacity says 3', async () => {
    const error = await create(nights(2), [
      { id: 1, status: 'confirmed', ...nights(3, new Date(start.getTime() - DAY)) },
    ]).catch((e: Error) => e)
    expect((error as Error).message).toMatch(/fully booked/i)
  })

  it('refuses a stay shorter than the minimum nights', async () => {
    const error = await create(nights(1)).catch((e: Error) => e)
    expect((error as Error).message).toMatch(/minimum number of nights/i)
  })

  it('refuses more guests than the cap, children included', async () => {
    const error = await create({ ...nights(2), partySize: 7, children: 2 }).catch((e: Error) => e)
    expect((error as Error).message).toMatch(/more people/i)
  })

  it('refuses room lines at a listing filed as a hotel too: whole property first', async () => {
    const error = await guardBookingWrite({
      data: {
        business: 12,
        customer: 5,
        partySize: 2,
        ...nights(2),
        rooms: [{ roomType: 4, count: 1 }],
      },
      req: {
        user: customer,
        payload: {
          findByID: async () => ({ ...getaway, subcategories: ['hotels', 'getaways'] }),
          find: async () => ({ docs: [] }),
        },
      },
      operation: 'create',
    } as unknown as Args).catch((e: Error) => e)
    expect((error as Error).message).toMatch(/no longer offered/i)
  })

  it('refuses room lines', async () => {
    const error = await create({ ...nights(2), rooms: [{ roomType: 4, count: 1 }] }).catch(
      (e: Error) => e,
    )
    expect((error as Error).message).toMatch(/no longer offered/i)
  })
})

/**
 * Children are part of the party and at least one guest is an adult: the same
 * split the booking service makes (core splitParty), applied to every write so
 * a direct create cannot store 5 children in a party of 2.
 */
describe('children within the party', () => {
  const start = new Date(Date.now() + 48 * HOUR)
  const write = (data: Record<string, unknown>) =>
    guardBookingWrite({
      data: {
        business: 10,
        customer: 5,
        start: start.toISOString(),
        end: new Date(start.getTime() + 2 * HOUR).toISOString(),
        ...data,
      },
      req: {
        user: staff,
        payload: {
          findByID: async () => ({
            id: 10,
            subcategories: ['restaurants'],
            booking: { enabled: true, capacity: 5, maxDurationMinutes: 240 },
          }),
          find: async () => ({ docs: [] }),
        },
      },
      operation: 'create',
    } as unknown as Args)

  it('clamps children to the party less one adult', async () => {
    expect(await write({ partySize: 2, children: 5 })).toMatchObject({ partySize: 2, children: 1 })
    expect(await write({ partySize: 1, children: 3 })).toMatchObject({ children: 0 })
    expect(await write({ partySize: 4, children: -2 })).toMatchObject({ children: 0 })
    expect(await write({ partySize: 4, children: 2 })).toMatchObject({ children: 2 })
  })
})
