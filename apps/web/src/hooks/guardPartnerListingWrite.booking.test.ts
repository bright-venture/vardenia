import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeOperationHook } from 'payload'
import { PARTNER_EDITABLE_BOOKING_KEYS } from '@vardenia/core'
import { Businesses } from '../collections/Businesses'
import { guardPartnerListingWrite } from './guardPartnerListingWrite'

/**
 * What an owner may change inside `booking` (restaurant booking, Task 1).
 *
 * Only core PARTNER_EDITABLE_BOOKING_KEYS: how long a table is held
 * (restaurants only), the lead time, and the cancellation notice
 * (restaurants, hotels and guest houses, Task 12b). Auto-confirm, capacity and
 * every other rule stay with the team, and so does switching booking on or
 * off (7 December 2026). The owner of any other kind of
 * place cannot touch `booking` at all. Runs the
 * real hook against the real Businesses config, `findByID` answering with the
 * listing as saved.
 */

type Args = Parameters<CollectionBeforeOperationHook>[0]

const owner = { id: 5, collection: 'business-users', businesses: [10, 11] }
const staff = { id: 1, collection: 'users', roles: ['staff'] }

const run = (opts: { data: unknown; user: unknown; saved?: Record<string, unknown> }) => {
  const findByID = vi.fn(async () => opts.saved ?? { id: 10, subcategories: ['restaurants'] })
  const find = vi.fn(async () => ({ docs: [] }))
  const args = { id: 10, data: opts.data, overrideAccess: false }
  const promise = guardPartnerListingWrite({
    args,
    operation: 'update',
    overrideAccess: false,
    collection: Businesses as never,
    context: {},
    req: { user: opts.user, payload: { findByID, find } },
  } as unknown as Args)
  return { promise: Promise.resolve(promise), findByID, args }
}

// With opening hours: booking cannot be switched on without them (final
// review D2, below), so the fixture every "switch on" case uses has them.
const HOURS = [{ day: 'fri', opens: '12:00', closes: '23:00', closed: false }]
const restaurant = { id: 10, subcategories: ['restaurants'], openingHours: HOURS }
const hotel = { id: 10, subcategories: ['hotels'] }

describe('an owner changing their booking settings', () => {
  it('lists exactly the keys an owner may change', () => {
    expect([...PARTNER_EDITABLE_BOOKING_KEYS]).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'leadTimeMinutes',
      'minPartySize',
      'maxPartySize',
      'maxAdvanceDays',
      'checkInTime',
      'checkOutTime',
      'maxDurationMinutes',
    ])
  })

  // The longest stay (10 December 2026): whole nights, 1 to 365, or empty.
  it('lets a guest-house owner set the longest stay in whole nights', async () => {
    const saved = { id: 10, subcategories: ['getaways'] }
    for (const value of [1440 * 14, null]) {
      const ok = run({ user: owner, saved, data: { booking: { maxDurationMinutes: value } } })
      await expect(ok.promise, String(value)).resolves.toBe(ok.args)
    }
    for (const value of [240, 1440 * 366, 0]) {
      const bad = run({ user: owner, saved, data: { booking: { maxDurationMinutes: value } } })
      await expect(bad.promise, String(value)).rejects.toThrow(/whole nights/)
    }
  })

  // Check-in and check-out (10 December 2026).
  it('lets a hotel or guest-house owner set check-in and check-out', async () => {
    for (const saved of [hotel, { id: 10, subcategories: ['getaways'] }]) {
      const data = { booking: { checkInTime: '14:00', checkOutTime: '10:30' } }
      const ok = run({ user: owner, saved, data })
      await expect(ok.promise, saved.subcategories.join()).resolves.toBe(ok.args)
      const cleared = run({ user: owner, saved, data: { booking: { checkInTime: null } } })
      await expect(cleared.promise).resolves.toBe(cleared.args)
    }
  })

  it('refuses check-in times from a restaurant owner', async () => {
    await expect(
      run({ user: owner, saved: restaurant, data: { booking: { checkInTime: '14:00' } } }).promise,
    ).rejects.toMatchObject({ status: 400 })
  })

  it('refuses a time that is not HH:MM, and check-out after check-in', async () => {
    for (const booking of [
      { checkInTime: '3pm' },
      { checkOutTime: '25:00' },
      { checkInTime: '10:00', checkOutTime: '12:00' },
    ]) {
      await expect(
        run({ user: owner, saved: hotel, data: { booking } }).promise,
        JSON.stringify(booking),
      ).rejects.toMatchObject({ status: 400 })
    }
  })

  it('judges the order against the saved time that was not sent', async () => {
    const saved = { ...hotel, booking: { checkInTime: '13:00' } }
    await expect(
      run({ user: owner, saved, data: { booking: { checkOutTime: '14:00' } } }).promise,
    ).rejects.toMatchObject({ status: 400 })
    const ok = run({ user: owner, saved, data: { booking: { checkOutTime: '12:00' } } })
    await expect(ok.promise).resolves.toBe(ok.args)
  })

  // Group sizes and how far ahead (9 December 2026).
  it('lets a restaurant owner set group sizes and days ahead', async () => {
    const data = { booking: { minPartySize: 2, maxPartySize: 12, maxAdvanceDays: 30 } }
    const { promise, args } = run({ user: owner, saved: restaurant, data })
    await expect(promise).resolves.toBe(args)
  })

  it('lets a hotel or guest-house owner set the days ahead, not group sizes', async () => {
    for (const saved of [hotel, { id: 10, subcategories: ['getaways'] }]) {
      const ok = run({ user: owner, saved, data: { booking: { maxAdvanceDays: 90 } } })
      await expect(ok.promise).resolves.toBe(ok.args)
      await expect(
        run({ user: owner, saved, data: { booking: { maxPartySize: 6 } } }).promise,
      ).rejects.toThrow(/"booking\.maxPartySize" can only be set on a restaurant/)
    }
  })

  it.each([
    ['minPartySize', 0],
    ['maxPartySize', 101],
    ['maxPartySize', 2.5],
    ['maxAdvanceDays', 0],
    ['maxAdvanceDays', 731],
    ['maxAdvanceDays', '30'],
  ])('refuses booking.%s = %j, naming it', async (key, value) => {
    const data = { booking: { [key]: value } }
    await expect(run({ user: owner, saved: restaurant, data }).promise).rejects.toThrow(
      new RegExp(`booking\\.${key}`),
    )
  })

  it('refuses a smallest group above the largest, the saved one counting', async () => {
    const saved = { ...restaurant, booking: { minPartySize: 1, maxPartySize: 6 } }
    await expect(
      run({ user: owner, saved, data: { booking: { minPartySize: 8 } } }).promise,
    ).rejects.toThrow(/cannot be more than/)
    const ok = run({ user: owner, saved, data: { booking: { minPartySize: 6 } } })
    await expect(ok.promise).resolves.toBe(ok.args)
  })

  // Booking on or off is the admin's switch (7 December 2026).
  it.each([[false], [true]])(
    'refuses booking.enabled (%s) from a restaurant owner, naming it',
    async (enabled) => {
      const data = { booking: { enabled } }
      await expect(run({ user: owner, saved: restaurant, data }).promise).rejects.toMatchObject({
        status: 400,
      })
      await expect(run({ user: owner, saved: restaurant, data }).promise).rejects.toThrow(
        /booking\.enabled/,
      )
    },
  )

  it('sets the cancellation notice and table duration on a restaurant', async () => {
    const { promise, args } = run({
      user: owner,
      saved: restaurant,
      data: { booking: { cancellationNoticeHours: 24, durationMode: 'open' } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it.each([
    ['autoConfirm', true],
    ['capacity', 99],
    ['minDurationMinutes', 30],
    ['cancellationPolicy', 'Anything goes'],
  ])('refuses booking.%s, naming it', async (key, value) => {
    const { promise } = run({ user: owner, data: { booking: { [key]: value } } })
    await expect(promise).rejects.toMatchObject({ status: 400 })
    await expect(run({ user: owner, data: { booking: { [key]: value } } }).promise).rejects.toThrow(
      new RegExp(`booking\\.${key}`),
    )
  })

  it.each([[0], [60], [1440]])('lets an owner set the lead time to %s minutes', async (minutes) => {
    for (const saved of [restaurant, hotel, { id: 10, subcategories: ['getaways'] }]) {
      const { promise, args } = run({
        user: owner,
        saved,
        data: { booking: { leadTimeMinutes: minutes } },
      })
      await expect(promise).resolves.toBe(args)
    }
  })

  it.each([[-1], [1441], [1.5], [null], ['60']])('refuses a lead time of %s', async (minutes) => {
    const { promise } = run({
      user: owner,
      saved: restaurant,
      data: { booking: { leadTimeMinutes: minutes } },
    })
    await expect(promise).rejects.toMatchObject({ status: 400 })
  })

  it('refuses an auto-confirm slipped in beside an allowed key', async () => {
    const { promise } = run({
      user: owner,
      data: { booking: { durationMode: '2h', autoConfirm: true } },
    })
    await expect(promise).rejects.toThrow(/autoConfirm/)
  })

  const guestHouse = { id: 10, subcategories: ['restaurants', 'getaways'] }
  const plainGuestHouse = { id: 10, subcategories: ['getaways'] }
  const tour = { id: 10, subcategories: ['guided-tours'] }
  const cafe = { id: 10, subcategories: ['cafes'] }

  /*
   * Task 12b (lead decision): the cancellation notice is the owner's to set
   * at a hotel and a guest house too. Before, these were refused `booking`
   * outright; switching on and the table duration still are.
   */
  it.each([[24], [0], [null]])(
    'lets a hotel or guest-house owner set the cancellation notice (%j)',
    async (hours) => {
      for (const saved of [hotel, guestHouse, plainGuestHouse]) {
        const { promise, args } = run({
          user: owner,
          saved,
          data: { booking: { cancellationNoticeHours: hours } },
        })
        await expect(promise, saved.subcategories.join()).resolves.toBe(args)
      }
    },
  )

  it.each([['durationMode', 'open']])(
    'refuses booking.%s (%j) from a hotel or guest-house owner, naming it',
    async (key, value) => {
      for (const saved of [hotel, guestHouse, plainGuestHouse]) {
        const data = { booking: { [key]: value } }
        await expect(
          run({ user: owner, saved, data }).promise,
          saved.subcategories.join(),
        ).rejects.toMatchObject({ status: 400 })
        await expect(run({ user: owner, saved, data }).promise).rejects.toThrow(
          new RegExp(`"booking\\.${key}" can only be set on a restaurant`),
        )
      }
    },
  )

  it('refuses enabled slipped in beside the notice at a hotel', async () => {
    const data = { booking: { cancellationNoticeHours: 24, enabled: true } }
    await expect(run({ user: owner, saved: hotel, data }).promise).rejects.toThrow(
      /booking\.enabled/,
    )
  })

  it('still refuses auto-confirm and capacity from a hotel owner', async () => {
    for (const extra of [{ autoConfirm: true }, { capacity: 99 }]) {
      const data = { booking: { cancellationNoticeHours: 24, ...extra } }
      await expect(run({ user: owner, saved: hotel, data }).promise).rejects.toMatchObject({
        status: 400,
      })
    }
  })

  // The range (0 to 72, whole) is the field's own validate, as at a
  // restaurant; it runs at a hotel too now that the admin condition shows the
  // field there (config test below).

  /*
   * Task 12b fix: the field's own 0-72 validate does not run on an owner's
   * save (its admin condition sees only the request body, which carries no
   * `subcategories`), so the guard checks the range itself.
   */
  it.each([
    [999],
    [-1],
    [1.5],
    ['12'],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [73],
    [true],
    [{}],
  ])('refuses a notice of %j hours from a hotel or restaurant owner', async (hours) => {
    for (const saved of [hotel, plainGuestHouse, restaurant]) {
      const data = { booking: { cancellationNoticeHours: hours } }
      await expect(
        run({ user: owner, saved, data }).promise,
        saved.subcategories.join(),
      ).rejects.toMatchObject({ status: 400 })
      await expect(run({ user: owner, saved, data }).promise).rejects.toThrow(
        /"booking\.cancellationNoticeHours" must be a whole number of hours from 0 to 72/,
      )
    }
  })

  it.each([[0], [2], [72], [null]])('accepts a notice of %j hours', async (hours) => {
    for (const saved of [hotel, plainGuestHouse, restaurant]) {
      const { promise, args } = run({
        user: owner,
        saved,
        data: { booking: { cancellationNoticeHours: hours } },
      })
      await expect(promise, saved.subcategories.join()).resolves.toBe(args)
    }
  })

  it.each([
    ['durationMode', 'open'],
    ['cancellationNoticeHours', 24],
  ])('refuses booking.%s (%j) on any other kind of place', async (key, value) => {
    for (const saved of [tour, cafe]) {
      const data = { booking: { [key]: value } }
      const { promise } = run({ user: owner, saved, data })
      await expect(promise, saved.subcategories.join()).rejects.toMatchObject({ status: 400 })
      await expect(run({ user: owner, saved, data }).promise).rejects.toThrow(
        /"booking" cannot be changed from a partner account/,
      )
    }
  })

  it('refuses an empty booking group on any other kind of place', async () => {
    const { promise } = run({ user: owner, saved: tour, data: { booking: {} } })
    await expect(promise).rejects.toMatchObject({ status: 400 })
  })

  it.each([[null], ['on'], [true], [[]]])('refuses booking: %j at a hotel', async (booking) => {
    await expect(run({ user: owner, saved: hotel, data: { booking } }).promise).rejects.toThrow(
      /"booking" must be an object/,
    )
  })

  it.each([[null], ['on'], [true], [[]]])('refuses booking: %j', async (booking) => {
    const { promise } = run({ user: owner, saved: restaurant, data: { booking } })
    await expect(promise).rejects.toMatchObject({ status: 400 })
    await expect(
      run({ user: owner, saved: restaurant, data: { booking } }).promise,
    ).rejects.toThrow(/"booking" must be an object/)
  })

  it('refuses a duration that is not on offer', async () => {
    const { promise } = run({ user: owner, data: { booking: { durationMode: '3h' } } })
    await expect(promise).rejects.toMatchObject({ status: 400 })
  })

  it('loads the saved listing once, even with media in the same body', async () => {
    const { promise, findByID } = run({
      user: owner,
      saved: { ...restaurant, heroImage: 1 },
      data: { heroImage: 1, booking: { durationMode: '2h' } },
    })
    await expect(promise).resolves.toBeTruthy()
    expect(findByID).toHaveBeenCalledTimes(1)
  })
})

describe('staff changing booking settings', () => {
  it('pass untouched, auto-confirm and capacity included', async () => {
    const data = { booking: { autoConfirm: true, capacity: 99, durationMode: 'open' } }
    const { promise, args, findByID } = run({ user: staff, saved: hotel, data })
    await expect(promise).resolves.toBe(args)
    expect(args.data).toEqual(data)
    expect(findByID).not.toHaveBeenCalled()
  })
})

describe('the booking fields in the config', () => {
  const group = Businesses.fields
  const find = (fields: unknown[], name: string): Record<string, unknown> | undefined => {
    for (const f of fields as Record<string, unknown>[]) {
      if (f.name === name) return f
      const tabs = f.tabs as { fields: unknown[] }[] | undefined
      const inner = [...(tabs ?? []).flatMap((t) => t.fields), ...((f.fields as unknown[]) ?? [])]
      const hit = inner.length ? find(inner, name) : undefined
      if (hit) return hit
    }
    return undefined
  }
  const booking = find(group, 'booking')!
  const sub = (name: string) => find(booking.fields as unknown[], name)!
  const ctx = (user: unknown) => ({ req: { user } }) as never
  const canUpdate = (name: string, user: unknown) =>
    (sub(name).access as { update: (a: never) => boolean }).update(ctx(user))

  it('lets staff and the owner change the owner booking settings', () => {
    for (const name of PARTNER_EDITABLE_BOOKING_KEYS) {
      expect(canUpdate(name, owner), name).toBe(true)
      expect(canUpdate(name, staff), name).toBe(true)
      expect(canUpdate(name, null), name).toBe(false)
    }
  })

  it('keeps auto-confirm, capacity and the other rules with staff', () => {
    for (const name of [
      'enabled',
      'capacity',
      'minDurationMinutes',
      'roomTypes',
      'cancellationPolicy',
    ]) {
      expect(canUpdate(name, owner), name).toBe(false)
      expect(canUpdate(name, staff), name).toBe(true)
    }
  })

  // 10 December 2026: the owner sets check-in and check-out (the guard keeps
  // them to hotels and guest houses).
  it('lets the owner and staff update check-in and check-out', () => {
    for (const name of ['checkInTime', 'checkOutTime', 'maxDurationMinutes']) {
      expect(canUpdate(name, owner), name).toBe(true)
      expect(canUpdate(name, staff), name).toBe(true)
    }
  })

  /*
   * Payload skips the validation of a field whose admin condition is false,
   * so the notice must be shown (and therefore validated) wherever an owner
   * may set it: a restaurant, a hotel and a guest house (Task 12b). The table
   * duration stays on restaurants.
   */
  it('shows the notice at the three services and the duration at restaurants only', () => {
    const rowOf = (name: string) =>
      (booking.fields as Record<string, unknown>[]).find(
        (f) =>
          f.name === name ||
          ((f.fields as Record<string, unknown>[] | undefined) ?? []).some((g) => g.name === name),
      )!
    type Condition = (data: unknown, siblings: unknown) => unknown
    const shows = (name: string, subcategories: string[]) => {
      const field = rowOf(name)
      const own = (sub(name).admin as { condition?: Condition } | undefined)?.condition
      const row =
        field.name === name ? undefined : (field.admin as { condition?: Condition })?.condition
      const data = { subcategories }
      return [own, row].every((c) => (c ? c(data, {}) === true : true))
    }
    for (const kind of [['restaurants'], ['hotels'], ['getaways'], ['restaurants', 'getaways']]) {
      expect(shows('cancellationNoticeHours', kind), kind.join()).toBe(true)
    }
    expect(shows('cancellationNoticeHours', ['guided-tours'])).toBe(false)
    expect(shows('durationMode', ['restaurants'])).toBe(true)
    for (const kind of [['hotels'], ['getaways'], ['guided-tours']]) {
      expect(shows('durationMode', kind), kind.join()).toBe(false)
    }
  })

  it('offers a two-hour or open table, and 0 to 72 hours notice', () => {
    const mode = sub('durationMode') as { options: { value: string }[] }
    expect(mode.options.map((o) => o.value)).toEqual(['2h', 'open'])
    const notice = sub('cancellationNoticeHours') as {
      min: number
      max: number
      validate: (v: unknown, o: unknown) => unknown
    }
    expect(notice.min).toBe(0)
    expect(notice.max).toBe(72)
    expect(notice.validate(2.5, {})).not.toBe(true)
    expect(notice.validate(73, {})).not.toBe(true)
    expect(notice.validate(24, {})).toBe(true)
    expect(notice.validate(null, {})).toBe(true)
  })
})

/*
 * Final review D2: booking needs opening hours to book against. Switching it
 * on is the admin's (7 December 2026, guardBookingHours covers staff); an
 * owner still cannot clear the hours while it is on. A legacy row already on
 * with no hours is not blocked from unrelated edits.
 */
describe('booking needs opening hours (owner)', () => {
  const legacy = { id: 10, subcategories: ['restaurants'], booking: { enabled: true } }

  it('refuses clearing the hours while booking is on', async () => {
    const saved = { ...restaurant, booking: { enabled: true } }
    await expect(
      run({ user: owner, saved, data: { openingHours: [] } }).promise,
    ).rejects.toMatchObject({ status: 400 })
  })

  it('refuses hours whose only session closes at 24:00 while booking is on, saying how to write midnight', async () => {
    const saved = { ...restaurant, booking: { enabled: true } }
    const data = { openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }] }
    await expect(run({ user: owner, saved, data }).promise).rejects.toMatchObject({ status: 400 })
    await expect(run({ user: owner, saved, data }).promise).rejects.toThrow(/00:00/)
  })

  it('accepts new hours with one readable session while booking is on', async () => {
    const saved = { ...restaurant, booking: { enabled: true } }
    const data = { openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }, ...HOURS] }
    const { promise, args } = run({ user: owner, saved, data })
    await expect(promise).resolves.toBe(args)
  })

  it('does not block a legacy row (on, no hours) from other edits', async () => {
    for (const data of [
      { name: 'Em Sherif' },
      { booking: { cancellationNoticeHours: 2 } },
      { booking: { durationMode: 'open' } },
      { openingHours: [] },
    ]) {
      const { promise, args } = run({ user: owner, saved: legacy, data })
      await expect(promise, JSON.stringify(data)).resolves.toBe(args)
    }
  })

  it('leaves hotels and guest houses alone', async () => {
    for (const saved of [
      { ...hotel, booking: { enabled: true } },
      { id: 10, subcategories: ['getaways'], booking: { enabled: true } },
    ]) {
      const { promise, args } = run({ user: owner, saved, data: { openingHours: [] } })
      await expect(promise).resolves.toBe(args)
    }
  })
})
