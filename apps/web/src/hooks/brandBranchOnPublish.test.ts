import { describe, expect, it } from 'vitest'
import { APIError } from 'payload'
import { memoryPayload, type Row } from '../lib/__fixtures__/memory-payload'
import { brandBranchOnPublish } from './brandBranchOnPublish'

/**
 * The brand of a partner's branch is chosen when the team publishes it
 * (brands and branches PRD, step 1, 11 December 2026).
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

  it('leaves listings that are not branches, and later saves, alone', async () => {
    const { payload, publish } = setup()
    const plain = branch({ branchOf: undefined })
    expect(await publish(plain)).toEqual({ _status: 'published' })
    const live = branch({ _status: 'published' })
    expect(await publish(live, { name: 'x' })).toEqual({ name: 'x' })
    expect(payload.db.brands ?? []).toHaveLength(0)
  })
})
