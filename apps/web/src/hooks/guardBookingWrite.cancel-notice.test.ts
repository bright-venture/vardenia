import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { guardBookingWrite } from './guardBookingWrite'

/**
 * The restaurant cancellation notice in the booking guard (Task 7, B10).
 *
 * Notice 2 h, an accepted booking at 19:00 in Beirut (17:00 UTC in winter):
 * the guest may cancel at 16:59 and not at 17:01; a pending request may be
 * cancelled at 18:59; the owner and staff are never limited. Since Task 12b
 * the same rule binds hotels and guest houses (room lines and whole stays,
 * counted from the stored start, which is check-in); any other kind of place
 * is never limited. The button is hidden on the account page, but this is the
 * rule: a PATCH sent by hand meets it here.
 */

type Args = Parameters<CollectionBeforeValidateHook>[0]

const customer = { id: 5, collection: 'customers' }
const owner = { id: 7, collection: 'business-users' }
const staff = { id: 1, collection: 'users', roles: ['staff'] }

const START = '2027-03-01T17:00:00.000Z' // 19:00 in Beirut
const END = '2027-03-01T19:00:00.000Z'

/** 16:59, 17:01 and 18:59 in Beirut, as UTC instants. */
const AT_1659 = new Date('2027-03-01T14:59:00.000Z')
const AT_1701 = new Date('2027-03-01T15:01:00.000Z')
const AT_1859 = new Date('2027-03-01T16:59:00.000Z')

const restaurant = (noticeHours: unknown, subcategories = ['restaurants']) => ({
  id: 10,
  subcategories,
  booking: { enabled: true, cancellationNoticeHours: noticeHours },
})

const booking = (over: Record<string, unknown> = {}) => ({
  id: 99,
  status: 'confirmed',
  customer: 5,
  business: 10,
  start: START,
  end: END,
  locale: 'en',
  ...over,
})

const run = (args: {
  user: unknown
  business?: Record<string, unknown> | null
  originalDoc?: Record<string, unknown>
  data?: Record<string, unknown>
  asked?: Record<string, unknown>
}) => {
  const findByID = vi.fn(async () => {
    if (args.business === null) return null
    return args.business ?? restaurant(2)
  })
  const data = args.data ?? { status: 'cancelled' }
  const promise = guardBookingWrite({
    data,
    req: { user: args.user, payload: { findByID }, data: args.asked ?? data },
    operation: 'update',
    originalDoc: args.originalDoc ?? booking(),
    context: {},
  } as unknown as Args)
  return { promise, findByID }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a guest cancelling an accepted restaurant booking', () => {
  it('works at 16:59 with a 2-hour notice', async () => {
    vi.setSystemTime(AT_1659)
    await expect(run({ user: customer }).promise).resolves.toBeTruthy()
  })

  it('is refused at 17:01 with a 403 naming the notice', async () => {
    vi.setSystemTime(AT_1701)
    const { promise } = run({ user: customer })
    await expect(promise).rejects.toMatchObject({ status: 403 })
    await expect(run({ user: customer }).promise).rejects.toThrow(/2 hours/)
  })

  it('carries a code and the hours for the account page to show in its language', async () => {
    vi.setSystemTime(AT_1701)
    await expect(run({ user: customer }).promise).rejects.toMatchObject({
      data: { code: 'cancel-notice', hours: 2 },
    })
  })

  it('is written in the booking language', async () => {
    vi.setSystemTime(AT_1701)
    await expect(
      run({ user: customer, originalDoc: booking({ locale: 'fr' }) }).promise,
    ).rejects.toThrow(/restaurant/i)
    const refusal = await run({ user: customer, originalDoc: booking({ locale: 'ar' }) })
      .promise.then(() => null)
      .catch((error: Error) => error.message)
    expect(refusal).toMatch(/[؀-ۿ]/)
  })

  it('says "1 hour", not "1 hours"', async () => {
    vi.setSystemTime(new Date('2027-03-01T16:30:00.000Z'))
    await expect(run({ user: customer, business: restaurant(1) }).promise).rejects.toThrow(
      /1 hour\b/,
    )
  })

  it('is refused after the start, whatever the notice', async () => {
    vi.setSystemTime(new Date('2027-03-01T17:30:00.000Z'))
    await expect(run({ user: customer }).promise).rejects.toMatchObject({ status: 403 })
  })

  /** Counted from the start, even when the owner accepted at 18:00 for 19:00. */
  it('is refused on a booking accepted late, inside the notice', async () => {
    vi.setSystemTime(new Date('2027-03-01T16:00:00.000Z'))
    await expect(run({ user: customer }).promise).rejects.toMatchObject({ status: 403 })
  })

  /** The listing's value now, never a value from when the booking was made. */
  it('reads the notice live from the listing', async () => {
    vi.setSystemTime(AT_1659)
    await expect(run({ user: customer, business: restaurant(3) }).promise).rejects.toMatchObject({
      status: 403,
    })
  })

  it('reads the times off the stored booking, not off the request', async () => {
    vi.setSystemTime(AT_1701)
    const later = {
      status: 'cancelled',
      start: '2027-03-02T17:00:00.000Z',
      end: '2027-03-02T19:00:00.000Z',
    }
    await expect(run({ user: customer, data: later, asked: later }).promise).rejects.toMatchObject({
      status: 403,
    })
    // Even when the dates are not in what was asked (a local API call).
    await expect(
      run({ user: customer, data: later, asked: { status: 'cancelled' } }).promise,
    ).rejects.toMatchObject({ status: 403 })
  })

  it('is allowed until the start with notice 0 or empty', async () => {
    vi.setSystemTime(AT_1859)
    for (const notice of [0, null, undefined, '']) {
      await expect(
        run({ user: customer, business: restaurant(notice) }).promise,
      ).resolves.toBeTruthy()
    }
    vi.setSystemTime(new Date(START))
    for (const notice of [0, null, undefined, '']) {
      await expect(
        run({ user: customer, business: restaurant(notice) }).promise,
      ).rejects.toMatchObject({
        status: 403,
        data: { code: 'cancel-started', wording: 'restaurant' },
      })
    }
  })
})

describe('a guest cancelling a pending restaurant request', () => {
  it('works at 18:59: the notice does not apply to a request', async () => {
    vi.setSystemTime(AT_1859)
    const { promise, findByID } = run({
      user: customer,
      originalDoc: booking({ status: 'pending' }),
    })
    await expect(promise).resolves.toBeTruthy()
    expect(findByID).not.toHaveBeenCalled()
  })
})

describe('who is never limited', () => {
  it('an owner cancels inside the notice', async () => {
    vi.setSystemTime(AT_1701)
    await expect(run({ user: owner }).promise).resolves.toBeTruthy()
  })

  it('staff cancel inside the notice', async () => {
    vi.setSystemTime(AT_1701)
    await expect(run({ user: staff }).promise).resolves.toBeTruthy()
  })

  it('a booking at any other kind of place, even with a notice stored', async () => {
    vi.setSystemTime(AT_1701)
    for (const kind of ['guided-tours', 'car-rental', 'activities']) {
      const { promise, findByID } = run({ user: customer, business: restaurant(2, [kind]) })
      await expect(promise, kind).resolves.toBeTruthy()
      expect(findByID).toHaveBeenCalledTimes(1)
    }
  })

  it('a booking whose listing no longer exists', async () => {
    vi.setSystemTime(AT_1701)
    await expect(run({ user: customer, business: null }).promise).resolves.toBeTruthy()
  })
})

describe('other changes by a guest', () => {
  /** A customer may only ever cancel: any other status is refused before the notice. */
  it('cannot reach another status to get round the notice', async () => {
    vi.setSystemTime(AT_1701)
    for (const status of ['completed', 'no-show', 'pending'] as const) {
      await expect(
        run({ user: customer, data: { status }, asked: { status } }).promise,
      ).rejects.toBeTruthy()
    }
  })

  it('a save that does not change the status is not a cancellation', async () => {
    vi.setSystemTime(AT_1701)
    const { promise, findByID } = run({
      user: customer,
      data: { notes: 'x' },
      asked: { notes: 'x' },
    })
    await expect(promise).resolves.toBeTruthy()
    expect(findByID).not.toHaveBeenCalled()
  })
})

/**
 * Task 12b (lead decision): hotels and guest houses follow the same rule.
 * A stay's stored start is check-in (15:00 in Beirut here, 13:00 UTC); its
 * end is check-out days later, so "after start" is what refuses, not the end.
 * Previously these asserted "never limited"; they now assert the rule.
 */
describe('a guest cancelling an accepted stay', () => {
  const CHECK_IN = '2027-03-01T13:00:00.000Z' // 15:00 in Beirut
  const CHECK_OUT = '2027-03-03T09:00:00.000Z' // two nights later, 11:00
  const stay = (over: Record<string, unknown> = {}) =>
    booking({ start: CHECK_IN, end: CHECK_OUT, partySize: 2, ...over })
  const roomLine = { rooms: [{ roomType: 3, count: 1 }] }
  /** 24 h notice: the cut-off is 28 February at 15:00 in Beirut (13:00 UTC). */
  const BEFORE = new Date('2027-02-28T12:59:00.000Z')
  const INSIDE = new Date('2027-02-28T13:01:00.000Z')

  const cases: [string, string[], Record<string, unknown>][] = [
    ['a hotel room booking', ['hotels'], roomLine],
    ['a hotel booking without room lines', ['hotels'], {}],
    ['a guest house', ['getaways'], {}],
  ]

  it.each(cases)('%s is refused inside the notice with a 403', async (_, kinds, over) => {
    vi.setSystemTime(INSIDE)
    const business = restaurant(24, kinds)
    await expect(
      run({ user: customer, business, originalDoc: stay(over) }).promise,
    ).rejects.toMatchObject({
      status: 403,
      data: { code: 'cancel-notice', hours: 24, wording: 'stay' },
    })
  })

  it.each(cases)('%s may be cancelled before the notice', async (_, kinds, over) => {
    vi.setSystemTime(BEFORE)
    const business = restaurant(24, kinds)
    await expect(
      run({ user: customer, business, originalDoc: stay(over) }).promise,
    ).resolves.toBeTruthy()
  })

  it('is refused after check-in, during the stay', async () => {
    vi.setSystemTime(new Date('2027-03-02T10:00:00.000Z'))
    await expect(
      run({ user: customer, business: restaurant(24, ['hotels']), originalDoc: stay(roomLine) })
        .promise,
    ).rejects.toMatchObject({ status: 403 })
  })

  it('speaks of the property and check-in, not the restaurant', async () => {
    vi.setSystemTime(INSIDE)
    const message = await run({
      user: customer,
      business: restaurant(24, ['hotels']),
      originalDoc: stay(roomLine),
    })
      .promise.then(() => '')
      .catch((error: Error) => error.message)
    expect(message).toMatch(/24 hours before check-in/)
    expect(message).toMatch(/property/)
    expect(message).not.toMatch(/restaurant/i)
  })

  it('binds a nightlife table too, and speaks of the venue (23 December 2026)', async () => {
    const venue = restaurant(2, ['nightlife'])
    vi.setSystemTime(AT_1659)
    await expect(run({ user: customer, business: venue }).promise).resolves.toBeTruthy()

    vi.setSystemTime(AT_1701)
    const refused = run({ user: customer, business: venue }).promise
    await expect(refused).rejects.toMatchObject({
      status: 403,
      data: { code: 'cancel-notice', hours: 2, wording: 'venue' },
    })
    await expect(refused).rejects.toThrow(/call the venue/)
    // The owner and the team are never bound by it.
    await expect(run({ user: staff, business: venue }).promise).resolves.toBeTruthy()

    vi.setSystemTime(AT_1859)
    const request = booking({ status: 'pending' })
    await expect(
      run({ user: customer, business: venue, originalDoc: request }).promise,
    ).resolves.toBeTruthy()
  })

  it('closes a nightlife table at its start when the venue set no notice', async () => {
    const venue = restaurant(null, ['nightlife'])
    vi.setSystemTime(AT_1859)
    await expect(run({ user: customer, business: venue }).promise).resolves.toBeTruthy()

    vi.setSystemTime(new Date(START))
    await expect(run({ user: customer, business: venue }).promise).rejects.toMatchObject({
      status: 403,
      data: { code: 'cancel-started', wording: 'venue' },
    })
    const request = booking({ status: 'pending' })
    await expect(
      run({ user: customer, business: venue, originalDoc: request }).promise,
    ).resolves.toBeTruthy()
  })

  it('keeps restaurant wording for a table at a hotel also filed as a restaurant', async () => {
    vi.setSystemTime(AT_1701)
    await expect(
      run({ user: customer, business: restaurant(2, ['hotels', 'restaurants']) }).promise,
    ).rejects.toMatchObject({ data: { wording: 'restaurant' } })
  })

  /** No notice set: until check-in, then not during the stay (23 December 2026). */
  it.each([[0], [null], [undefined], ['']])(
    'is allowed until check-in with notice %j',
    async (notice) => {
      vi.setSystemTime(new Date('2027-03-01T12:59:00.000Z'))
      for (const kinds of [['hotels'], ['getaways']]) {
        await expect(
          run({ user: customer, business: restaurant(notice, kinds), originalDoc: stay(roomLine) })
            .promise,
          kinds.join(),
        ).resolves.toBeTruthy()
      }
      vi.setSystemTime(new Date(CHECK_IN))
      for (const kinds of [['hotels'], ['getaways']]) {
        await expect(
          run({ user: customer, business: restaurant(notice, kinds), originalDoc: stay(roomLine) })
            .promise,
          kinds.join(),
        ).rejects.toMatchObject({
          status: 403,
          data: { code: 'cancel-started', wording: 'stay' },
        })
      }
    },
  )

  it('never limits the hotel owner or staff', async () => {
    vi.setSystemTime(INSIDE)
    for (const user of [owner, staff]) {
      await expect(
        run({ user, business: restaurant(24, ['hotels']), originalDoc: stay(roomLine) }).promise,
      ).resolves.toBeTruthy()
    }
  })

  it('lets a pending stay request be cancelled inside the notice', async () => {
    vi.setSystemTime(INSIDE)
    await expect(
      run({
        user: customer,
        business: restaurant(24, ['getaways']),
        originalDoc: stay({ status: 'pending' }),
      }).promise,
    ).resolves.toBeTruthy()
  })
})
