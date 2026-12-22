import { describe, expect, it } from 'vitest'
import { APIError } from 'payload'
import { memoryPayload, type Row } from '../lib/__fixtures__/memory-payload'
import { brandBranchOnPublish, similarBrandMessage } from './brandBranchOnPublish'

/**
 * The brand of a partner's branch is chosen when the team publishes it
 * (brands and branches PRD, step 1, 11 December 2026), and every new place
 * gets its own brand on first publish.
 */

const restaurant = (over: Partial<Row> = {}): Row => ({
  id: 10,
  name: 'Bella',
  slug: 'bella',
  subcategories: ['restaurants'],
  _status: 'published',
  ...over,
})

const branch = (over: Partial<Row> = {}): Row => ({
  id: 20,
  name: 'Bella Achrafieh',
  slug: 'bella-achrafieh',
  subcategories: ['restaurants'],
  branchOf: 10,
  _status: 'draft',
  ...over,
})

function setup(seed: { businesses?: Row[]; brands?: Row[] } = {}) {
  const payload = memoryPayload({
    businesses: seed.businesses ?? [restaurant(), branch()],
    brands: seed.brands ?? [],
  })
  const publish = (doc: Row = branch(), data: Record<string, unknown> = { _status: 'published' }) =>
    brandBranchOnPublish({
      data,
      originalDoc: doc,
      req: { payload, user: { id: 1, collection: 'users', roles: ['staff'] } },
      operation: 'update',
    } as never) as Promise<Record<string, unknown>>
  return { payload, publish }
}

describe('brandBranchOnPublish', () => {
  it('makes a brand from the restaurant and puts both in it', async () => {
    const { payload, publish } = setup()
    const out = await publish()
    expect(payload.db.brands).toHaveLength(1)
    const brand = payload.db.brands![0]!
    expect(brand).toMatchObject({ name: 'Bella', slug: 'bella' })
    expect(out.brand).toBe(brand.id)
    expect(payload.db.businesses!.find((r) => r.id === 10)!.brand).toBe(brand.id)
  })

  it('joins the restaurant brand when it has one', async () => {
    const { payload, publish } = setup({
      businesses: [restaurant({ brand: 4 }), branch()],
      brands: [{ id: 4, name: 'Bella', slug: 'bella', published: true }],
    })
    const out = await publish()
    expect(out.brand).toBe(4)
    expect(payload.db.brands).toHaveLength(1)
  })

  it('keeps a brand staff already set', async () => {
    const { payload, publish } = setup({
      brands: [{ id: 9, name: 'Bella Group', slug: 'bella-group', published: true }],
    })
    const out = await publish(branch({ brand: 9 }))
    expect(out.brand).toBe(9)
    expect(payload.db.brands).toHaveLength(1)
    // The restaurant had none, so it joins the branch's brand.
    expect(payload.db.businesses!.find((r) => r.id === 10)!.brand).toBe(9)
  })

  it('stops and names a similar brand rather than making a second one', async () => {
    const { payload, publish } = setup({
      businesses: [restaurant({ name: 'Burger King Jounieh' }), branch()],
      brands: [{ id: 3, name: 'Burger King', slug: 'burger-king', published: true }],
    })
    await expect(publish()).rejects.toThrow(APIError)
    await expect(publish()).rejects.toThrow(/Burger King/)
    expect(payload.db.brands).toHaveLength(1)
  })

  it('words the stop so the admin toast does not split it into a list', () => {
    for (const names of [['Burger King'], ['Salt, Pepper: Grill', 'Salt']]) {
      const message = similarBrandMessage(names)
      expect(message).not.toMatch(/[:,]/)
      expect(message).toContain('Brand on the General tab')
    }
    expect(similarBrandMessage(['Burger King'])).toMatch(
      /^The brand "Burger King" already exists\./,
    )
  })

  it('gives a new place its own brand on first publish, without the town', async () => {
    const { payload, publish } = setup({ businesses: [] })
    const place: Row = {
      id: 30,
      name: 'Cedar House Batroun',
      slug: 'cedar-house-batroun',
      subcategories: ['restaurants'],
      city: 'batroun',
      _status: 'draft',
    }
    payload.db.businesses!.push(place)
    const out = await publish(place)
    expect(payload.db.brands).toHaveLength(1)
    expect(payload.db.brands![0]).toMatchObject({ name: 'Cedar House', slug: 'cedar-house' })
    expect(out.brand).toBe(payload.db.brands![0]!.id)
  })

  it('stops a new place whose name matches an existing brand (franchise)', async () => {
    const { payload, publish } = setup({
      businesses: [],
      brands: [{ id: 4, name: 'Burger King', slug: 'burger-king', published: true }],
    })
    const place: Row = {
      id: 31,
      name: 'Burger King Jounieh',
      slug: 'burger-king-jounieh',
      subcategories: ['restaurants'],
      _status: 'draft',
    }
    await expect(publish(place)).rejects.toThrow(/Burger King/)
    expect(payload.db.brands).toHaveLength(1)
  })

  it('leaves listings with no kind, and later saves, alone', async () => {
    const { payload, publish } = setup()
    const noKind = branch({ branchOf: undefined, subcategories: [] })
    expect(await publish(noKind)).toEqual({ _status: 'published' })
    const live = branch({ _status: 'published' })
    expect(await publish(live, { name: 'x' })).toEqual({ name: 'x' })
    expect(payload.db.brands ?? []).toHaveLength(0)
  })
})
