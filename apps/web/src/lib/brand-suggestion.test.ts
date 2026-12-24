import { describe, expect, it } from 'vitest'
import { memoryPayload, type Row } from './__fixtures__/memory-payload'
import { createSeparateBrand, suggestBrands } from './brand-suggestion'

/** The brand choice of an unpublished listing (22 December 2026). */

const listing = (over: Partial<Row> = {}): Row => ({
  id: 36,
  name: 'Burger King',
  category: 'food-and-beverage',
  subcategories: ['restaurants'],
  city: 'deir-el-qamar',
  governorate: 'chouf',
  submission: { ownerEmail: 'Owner@Example.com' },
  _status: 'draft',
  ...over,
})
const member = (over: Partial<Row> = {}): Row =>
  listing({
    id: 33,
    name: 'Burger King Broummana',
    town: 'Broummana',
    brand: 15,
    submission: { ownerEmail: 'other@example.com' },
    _status: 'published',
    ...over,
  })
const staff = { id: 1, collection: 'users', roles: ['staff'] }

function setup(own: Row = listing(), others: Row[] = [member()], partners: Row[] = []) {
  const payload = memoryPayload({
    businesses: [own, ...others],
    brands: [{ id: 15, name: 'Burger King', slug: 'burger-king' }],
    'business-users': partners,
  })
  const req = (user: unknown = staff) => ({ payload, user }) as never
  return { payload, req }
}

describe('suggestBrands', () => {
  it('names the similar brand, its listings and whether the owner is the same', async () => {
    const { req } = setup()
    expect(await suggestBrands(req(), 36)).toEqual({
      ok: true,
      name: 'Burger King',
      brands: [
        {
          id: 15,
          name: 'Burger King',
          listings: [{ id: 33, name: 'Burger King Broummana', place: 'Broummana' }],
          sameOwner: false,
          full: false,
        },
      ],
    })
  })

  it('knows the same owner by email, or by their partner account', async () => {
    const same = async (others: Row[], partners: Row[] = []) => {
      const outcome = await suggestBrands(setup(listing(), others, partners).req(), 36)
      return outcome.ok && outcome.brands[0]!.sameOwner
    }
    expect(await same([member({ submission: { ownerEmail: 'owner@example.com' } })])).toBe(true)
    expect(
      await same(
        [member({ submission: {} })],
        [{ id: 5, email: 'owner@example.com', businesses: [33] }],
      ),
    ).toBe(true)
    expect(await same([member({ submission: {} })])).toBe(false)
  })

  it('suggests nothing once the brand is decided, published or of another name', async () => {
    for (const own of [
      listing({ brand: 15 }),
      listing({ _status: 'published' }),
      listing({ name: 'Cedar House' }),
      // A branch joins the brand of the place it came from by itself.
      listing({ branchOf: 33 }),
    ]) {
      expect(await suggestBrands(setup(own).req(), 36)).toMatchObject({ ok: true, brands: [] })
    }
  })

  it('is for staff only', async () => {
    const { req, payload } = setup()
    for (const user of [null, { id: 2, collection: 'business-users' }]) {
      expect(await suggestBrands(req(user), 36)).toMatchObject({ ok: false, status: 403 })
      expect(await createSeparateBrand(req(user), 36)).toMatchObject({ ok: false, status: 403 })
    }
    expect(payload.db.brands).toHaveLength(1)
  })
})

describe('createSeparateBrand', () => {
  it('makes a second brand with its own address, and leaves the listing unsaved', async () => {
    const { req, payload } = setup()
    const outcome = await createSeparateBrand(req(), 36)
    expect(outcome).toMatchObject({ ok: true, brand: { name: 'Burger King' } })
    expect(payload.db.brands).toHaveLength(2)
    expect(payload.db.brands![1]!.slug).toBe('burger-king-2')
    expect(payload.db.businesses![0]!.brand).toBeUndefined()
  })

  it('refuses a listing whose brand is decided', async () => {
    const { req, payload } = setup(listing({ brand: 15 }))
    expect(await createSeparateBrand(req(), 36)).toMatchObject({ ok: false, status: 400 })
    expect(payload.db.brands).toHaveLength(1)
  })
})
