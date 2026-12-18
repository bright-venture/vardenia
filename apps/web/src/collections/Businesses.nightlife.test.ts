import { describe, expect, it, vi } from 'vitest'
import { ValidationError } from 'payload'
import type { CollectionBeforeValidateHook } from 'payload'

vi.mock('../lib/booking-lock', () => ({ lockBookingSlots: vi.fn(async () => {}) }))

const { Businesses } = await import('./Businesses')
const { guardKindFields } = await import('../hooks/guardKindFields')

/**
 * Nightlife booking setup on the listing (17 December 2026): the public
 * `nightlife` group, nightlife listings only, and the event night additions.
 */

type Loose = {
  name?: string
  type?: string
  maxRows?: number
  min?: number
  max?: number
  required?: boolean
  defaultValue?: unknown
  options?: ({ value: string } | string)[]
  fields?: Loose[]
  tabs?: { label?: string; fields: Loose[]; admin?: { condition?: (data: object) => boolean } }[]
  access?: Record<string, unknown>
  validate?: (value: unknown, args: object) => true | string
}

const all = (fields: Loose[]): Loose[] =>
  fields.flatMap((f) => [
    f,
    ...(f.fields ? all(f.fields) : []),
    ...(f.tabs ? f.tabs.flatMap((tab) => all(tab.fields)) : []),
  ])
const top = Businesses.fields as unknown as Loose[]
const find = (name: string) => all(top).find((f) => f.name === name)!
const sub = (parent: Loose, name: string) => all(parent.fields ?? []).find((f) => f.name === name)!

describe('the nightlife group', () => {
  const group = find('nightlife')

  it('has table types, packages, extras and house rules, all public', () => {
    expect(group.type).toBe('group')
    expect(group.access?.read).toBeUndefined()
    for (const name of ['tableTypes', 'packages', 'extras']) {
      expect(sub(group, name).type).toBe('array')
    }
    expect(sub(group, 'rules').type).toBe('group')
  })

  it('caps the rows', () => {
    expect(sub(group, 'tableTypes').maxRows).toBe(10)
    expect(sub(group, 'packages').maxRows).toBe(20)
    expect(sub(group, 'extras').maxRows).toBe(20)
  })

  it('prices a package from zero, required, with a per-table or per-guest unit', () => {
    const pack = sub(group, 'packages')
    expect(sub(pack, 'price')).toMatchObject({ type: 'number', required: true, min: 0 })
    const units = (sub(pack, 'unit').options ?? []).map((o) =>
      typeof o === 'string' ? o : o.value,
    )
    expect(units).toEqual(['per-table', 'per-guest'])
    expect(sub(pack, 'active').defaultValue).toBe(true)
  })

  it('lets an extra be priced each, per table or per guest', () => {
    const units = (sub(sub(group, 'extras'), 'unit').options ?? []).map((o) =>
      typeof o === 'string' ? o : o.value,
    )
    expect(units).toEqual(['per-table', 'per-guest', 'each'])
  })

  it('sits in a tab shown for nightlife only', () => {
    const tabs = top.find((f) => f.type === 'tabs')!.tabs!
    const tab = tabs.find((t) => all(t.fields).some((f) => f.name === 'nightlife'))!
    expect(tab.admin?.condition?.({ subcategories: ['nightlife'] })).toBe(true)
    expect(tab.admin?.condition?.({ subcategories: ['restaurants'] })).toBe(false)
  })
})

describe('event nights', () => {
  const nights = find('eventNights')

  it('may carry a kind, a start time and a closed switch', () => {
    const kinds = (sub(nights, 'type').options ?? []).map((o) =>
      typeof o === 'string' ? o : o.value,
    )
    expect(kinds).toContain('one-man-show')
    expect(kinds).toHaveLength(11)
    expect(sub(nights, 'type').required).toBeFalsy()
    expect(sub(nights, 'closed').type).toBe('checkbox')
  })

  it('accepts an empty start time and refuses a bad one', () => {
    const start = sub(nights, 'startTime')
    expect(start.validate?.('', {})).toBe(true)
    expect(start.validate?.(undefined, {})).toBe(true)
    expect(start.validate?.('21:30', {})).toBe(true)
    expect(start.validate?.('9pm', {})).not.toBe(true)
  })
})

describe('nightlife listings only (guardKindFields)', () => {
  type Args = Parameters<CollectionBeforeValidateHook>[0]
  const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
    Promise.resolve().then(() =>
      guardKindFields({
        data,
        originalDoc,
        operation: originalDoc ? 'update' : 'create',
        collection: Businesses,
        req: {},
        context: {},
      } as unknown as Args),
    )
  const setup = { packages: [{ name: 'Open Bar', price: 45, unit: 'per-guest' }] }

  it('saves setup on a nightlife listing', async () => {
    await expect(run({ subcategories: ['nightlife'], nightlife: setup })).resolves.toBeTruthy()
    await expect(run({ nightlife: setup }, { subcategories: ['nightlife'] })).resolves.toBeTruthy()
  })

  it.each([['restaurants'], ['hotels'], ['cafes']])('refuses setup on %s', async (kind) => {
    const error = await run({ subcategories: [kind], nightlife: setup }).catch((e) => e)
    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).data.errors[0]).toMatchObject({ path: 'nightlife' })
  })

  it('ignores an empty group sent back by a form', async () => {
    await expect(
      run({
        subcategories: ['restaurants'],
        nightlife: { packages: [], extras: [], tableTypes: [] },
      }),
    ).resolves.toBeTruthy()
  })
})

describe('validation of what an owner or the API may save (18 December 2026)', () => {
  const group = find('nightlife')
  const check = (field: Loose, value: unknown, siblingData: object) =>
    field.validate?.(value, { siblingData, data: {}, req: { t: (k: string) => k } })

  it.each([
    ['tableTypes', 'maxSeats', 'minSeats'],
    ['packages', 'maxGuests', 'minGuests'],
  ])('refuses the most %s below the fewest, wherever it is saved from', (array, high, low) => {
    const field = sub(sub(group, array), high)
    expect(typeof check(field, 2, { [low]: 5 })).toBe('string')
    expect(check(field, 5, { [low]: 5 })).toBe(true)
    expect(check(field, undefined, { [low]: 5 })).toBe(true)
    expect(check(field, 4, {})).toBe(true)
  })

  it('accepts only a short list of short ids as the package nights', () => {
    const nights = sub(sub(group, 'packages'), 'nights')
    expect(check(nights, undefined, {})).toBe(true)
    expect(check(nights, [], {})).toBe(true)
    expect(check(nights, ['n1', 'n2'], {})).toBe(true)
    for (const bad of ['n1', { a: 1 }, [1], [''], ['x'.repeat(65)], Array(21).fill('a')]) {
      expect(typeof check(nights, bad, {})).toBe('string')
    }
  })
})

describe('a nightlife venue is a nightlife venue only', () => {
  const subs = find('subcategories')
  const check = (value: string[]) =>
    subs.validate?.(value, {
      data: { category: 'food-and-beverage' },
      req: { t: (k: string) => k },
    })

  it('refuses nightlife together with a restaurant', () => {
    expect(typeof check(['nightlife', 'restaurants'])).toBe('string')
  })

  it('still allows nightlife alone, with a cafe or pool, and restaurants without nightlife', () => {
    expect(check(['nightlife'])).toBe(true)
    expect(check(['nightlife', 'cafes'])).toBe(true)
    expect(check(['restaurants', 'cafes'])).toBe(true)
  })
})

describe('each service stands alone (guardKindFields, every door)', () => {
  type Args = Parameters<CollectionBeforeValidateHook>[0]
  const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
    Promise.resolve().then(() =>
      guardKindFields({
        data,
        originalDoc,
        operation: originalDoc ? 'update' : 'create',
        collection: Businesses,
        req: {},
        context: {},
      } as unknown as Args),
    )

  it.each([
    [['nightlife', 'restaurants']],
    [['restaurants', 'hotels']],
    [['restaurants', 'getaways']],
    [['nightlife', 'hotels']],
    [['nightlife', 'getaways']],
  ])('refuses %j on one listing', async (subcategories) => {
    await expect(run({ subcategories })).rejects.toThrow(ValidationError)
  })

  it.each([
    [['nightlife']],
    [['restaurants']],
    [['hotels']],
    [['getaways']],
    [['nightlife', 'cafes']],
    [['restaurants', 'cafes']],
  ])('allows %j', async (subcategories) => {
    await expect(run({ subcategories })).resolves.toBeDefined()
  })

  it('judges the kinds after the save, so a stored dual listing is refused when it is next saved', async () => {
    await expect(
      run({ tagline: 'x' }, { subcategories: ['restaurants', 'nightlife'] }),
    ).rejects.toThrow(ValidationError)
  })
})
