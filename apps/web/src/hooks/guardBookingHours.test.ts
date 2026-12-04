import { describe, expect, it } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { Businesses } from '../collections/Businesses'
import { guardBookingHours } from './guardBookingHours'

/**
 * Booking needs opening hours (final review D2), for every save of a listing:
 * staff in the admin, the local API, and owners (whose own guard refuses
 * first, hooks/guardPartnerListingWrite). Refused only when the save switches
 * booking on for a restaurant with no usable hours after it, or takes usable
 * hours away while booking stays on. A legacy row already on with no hours can
 * still be edited, including by the admin form, which sends everything back.
 */

type Args = Parameters<CollectionBeforeValidateHook>[0]

const HOURS = [{ day: 'fri', opens: '12:00', closes: '23:00', closed: false }]

const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
  guardBookingHours({
    data,
    originalDoc,
    operation: originalDoc ? 'update' : 'create',
    context: {},
    collection: Businesses as never,
    req: {} as never,
  } as unknown as Args)

const restaurant = { id: 10, subcategories: ['restaurants'] }

/** The refusal: a ValidationError on `openingHours` that says why. */
const refused = (call: () => unknown) => {
  let caught: unknown
  try {
    call()
  } catch (error) {
    caught = error
  }
  const errors = (caught as { data?: { errors?: { path: string; message: string }[] } } | undefined)
    ?.data?.errors
  return errors?.[0]?.path === 'openingHours' && /needs opening hours/.test(errors[0].message)
}

describe('guardBookingHours (staff and every other save)', () => {
  it('refuses switching booking on for a restaurant with no hours', () => {
    expect(refused(() => run({ booking: { enabled: true } }, restaurant))).toBe(true)
    const closed = { ...restaurant, openingHours: [{ day: 'mon', closed: true }] }
    expect(refused(() => run({ booking: { enabled: true } }, closed))).toBe(true)
  })

  it('refuses creating a restaurant with booking on and no hours', () => {
    expect(refused(() => run({ subcategories: ['restaurants'], booking: { enabled: true } }))).toBe(
      true,
    )
  })

  it('accepts hours in the same save, or saved hours', () => {
    expect(() => run({ openingHours: HOURS, booking: { enabled: true } }, restaurant)).not.toThrow()
    expect(() =>
      run({ booking: { enabled: true } }, { ...restaurant, openingHours: HOURS }),
    ).not.toThrow()
  })

  it('refuses clearing the hours while booking stays on', () => {
    const saved = { ...restaurant, openingHours: HOURS, booking: { enabled: true } }
    expect(refused(() => run({ openingHours: [] }, saved))).toBe(true)
    // The admin form sends the whole document back.
    expect(refused(() => run({ ...saved, openingHours: [] }, saved))).toBe(true)
    expect(() => run({ openingHours: [], booking: { enabled: false } }, saved)).not.toThrow()
  })

  it('does not block a legacy row already on with no hours', () => {
    const legacy = { ...restaurant, name: 'Old', booking: { enabled: true } }
    expect(() => run({ name: 'New' }, legacy)).not.toThrow()
    // The admin form: everything sent back, one field changed.
    expect(() => run({ ...legacy, name: 'New' }, legacy)).not.toThrow()
    expect(() => run({ ...legacy, booking: { enabled: true, capacity: 30 } }, legacy)).not.toThrow()
    expect(() => run({ openingHours: [] }, legacy)).not.toThrow()
  })

  it('leaves hotels, guest houses and other kinds alone', () => {
    for (const subcategories of [['hotels'], ['getaways'], ['guided-tours']]) {
      expect(() => run({ booking: { enabled: true } }, { id: 1, subcategories })).not.toThrow()
      expect(() => run({ subcategories, booking: { enabled: true } })).not.toThrow()
    }
  })

  it('judges the kinds after the save: a hotel made a restaurant, booking switched on', () => {
    expect(
      refused(() =>
        run(
          { subcategories: ['restaurants'], booking: { enabled: true } },
          { id: 1, subcategories: ['hotels'] },
        ),
      ),
    ).toBe(true)
  })

  it('leaves a hotel also filed as a restaurant alone, switching on with no hours', () => {
    expect(() =>
      run({ booking: { enabled: true } }, { id: 1, subcategories: ['hotels', 'restaurants'] }),
    ).not.toThrow()
    expect(() =>
      run(
        { subcategories: ['hotels', 'restaurants'], booking: { enabled: true } },
        { id: 1, subcategories: ['hotels'] },
      ),
    ).not.toThrow()
  })

  it('refuses a restaurant whose only session closes at 24:00', () => {
    const late = [{ day: 'fri', opens: '12:00', closes: '24:00' }]
    expect(refused(() => run({ openingHours: late, booking: { enabled: true } }, restaurant))).toBe(
      true,
    )
  })

  it('is wired as a beforeValidate hook of Businesses', () => {
    expect(Businesses.hooks?.beforeValidate).toContain(guardBookingHours)
  })
})
