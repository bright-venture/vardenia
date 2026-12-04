import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeOperationHook } from 'payload'
import { PARTNER_EDITABLE_BOOKING_KEYS } from '@vardenia/core'
import { Businesses } from '../collections/Businesses'
import { guardPartnerListingWrite } from './guardPartnerListingWrite'

/**
 * What an owner may change inside `booking` (restaurant booking, Task 1).
 *
 * Only core PARTNER_EDITABLE_BOOKING_KEYS: switching booking on or off and
 * how long a table is held (restaurants only), and the cancellation notice
 * (restaurants, hotels and guest houses, Task 12b). Auto-confirm, capacity and
 * every other rule stay with the team, and the owner of any other kind of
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
      'enabled',
      'cancellationNoticeHours',
      'durationMode',
      'leadTimeMinutes',
    ])
  })

  it.each([[false], [true]])('switches booking on a restaurant to %s', async (enabled) => {
    const { promise, args } = run({
      user: owner,
      saved: restaurant,
      data: { booking: { enabled } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it('sets the cancellation notice and table duration on a restaurant', async () => {
    const { promise, args } = run({
      user: owner,
      saved: restaurant,
      data: { booking: { enabled: true, cancellationNoticeHours: 24, durationMode: 'open' } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it.each([
    ['autoConfirm', true],
    ['capacity', 99],
    ['maxPartySize', 20],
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
      data: { booking: { enabled: true, autoConfirm: true } },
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

  it.each([
    ['enabled', false],
    ['enabled', true],
    ['durationMode', 'open'],
  ])('refuses booking.%s (%j) from a hotel or guest-house owner, naming it', async (key, value) => {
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
  })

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
    ['enabled', false],
    ['enabled', true],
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

  it('lets staff and the owner change enabled and the two restaurant settings', () => {
    for (const name of PARTNER_EDITABLE_BOOKING_KEYS) {
      expect(canUpdate(name, owner), name).toBe(true)
      expect(canUpdate(name, staff), name).toBe(true)
      expect(canUpdate(name, null), name).toBe(false)
    }
  })

  it('keeps auto-confirm, capacity and the other rules with staff', () => {
    for (const name of [
      'autoConfirm',
      'capacity',
      'minPartySize',
      'maxPartySize',
      'maxAdvanceDays',
      'minDurationMinutes',
      'maxDurationMinutes',
      'roomTypes',
      'checkInTime',
      'checkOutTime',
      'cancellationPolicy',
    ]) {
      expect(canUpdate(name, owner), name).toBe(false)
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
 * Final review D2: booking needs opening hours to book against. An owner
 * cannot switch it on for a restaurant with no usable hours, nor clear the
 * hours while it is on. The saved listing is merged with the body: hours sent
 * in the same save count. A legacy row already on with no hours is not
 * blocked from unrelated edits.
 */
describe('booking needs opening hours (owner)', () => {
  const bare = { id: 10, subcategories: ['restaurants'] }
  const closedAllWeek = {
    ...bare,
    openingHours: [
      { day: 'mon', closed: true },
      { day: 'tue', opens: '', closes: '' },
    ],
  }
  const legacy = { ...bare, booking: { enabled: true } }

  it('refuses switching booking on without hours, with a 400 naming it', async () => {
    for (const saved of [bare, closedAllWeek]) {
      const data = { booking: { enabled: true } }
      await expect(run({ user: owner, saved, data }).promise).rejects.toMatchObject({
        status: 400,
      })
      await expect(run({ user: owner, saved, data }).promise).rejects.toThrow(
        /"booking\.enabled" needs opening hours/,
      )
    }
  })

  it('accepts hours sent in the same save', async () => {
    const { promise, args } = run({
      user: owner,
      saved: bare,
      data: { openingHours: HOURS, booking: { enabled: true } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it('refuses hours sent in the same save that are not usable', async () => {
    const data = {
      openingHours: [{ day: 'mon', opens: '9am', closes: '23:00' }],
      booking: { enabled: true },
    }
    await expect(run({ user: owner, saved: bare, data }).promise).rejects.toThrow(/opening hours/)
  })

  it('accepts saved hours', async () => {
    const { promise, args } = run({
      user: owner,
      saved: restaurant,
      data: { booking: { enabled: true } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it('refuses clearing the hours while booking is on', async () => {
    const saved = { ...restaurant, booking: { enabled: true } }
    await expect(
      run({ user: owner, saved, data: { openingHours: [] } }).promise,
    ).rejects.toMatchObject({ status: 400 })
  })

  it('accepts clearing the hours while switching booking off', async () => {
    const saved = { ...restaurant, booking: { enabled: true } }
    const { promise, args } = run({
      user: owner,
      saved,
      data: { openingHours: [], booking: { enabled: false } },
    })
    await expect(promise).resolves.toBe(args)
  })

  it('does not block a legacy row (on, no hours) from other edits', async () => {
    for (const data of [
      { name: 'Em Sherif' },
      { booking: { cancellationNoticeHours: 2 } },
      { booking: { enabled: true, durationMode: 'open' } },
      { openingHours: [] },
    ]) {
      const { promise, args } = run({ user: owner, saved: legacy, data })
      await expect(promise, JSON.stringify(data)).resolves.toBe(args)
    }
  })

  it('leaves a hotel also filed as a restaurant alone: it switches on with no hours', async () => {
    const saved = { id: 10, subcategories: ['hotels', 'restaurants'], booking: { enabled: false } }
    const { promise, args } = run({ user: owner, saved, data: { booking: { enabled: true } } })
    await expect(promise).resolves.toBe(args)
  })

  it('refuses hours whose only session closes at 24:00, saying how to write midnight', async () => {
    const data = {
      openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }],
      booking: { enabled: true },
    }
    await expect(run({ user: owner, saved: bare, data }).promise).rejects.toMatchObject({
      status: 400,
    })
    await expect(run({ user: owner, saved: bare, data }).promise).rejects.toThrow(/00:00/)
  })

  it('accepts a mix with one readable session', async () => {
    const data = {
      openingHours: [{ day: 'fri', opens: '12:00', closes: '24:00' }, ...HOURS],
      booking: { enabled: true },
    }
    const { promise, args } = run({ user: owner, saved: bare, data })
    await expect(promise).resolves.toBe(args)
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
