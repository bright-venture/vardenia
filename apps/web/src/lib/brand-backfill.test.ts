import { describe, expect, it } from 'vitest'
import { memoryPayload } from './__fixtures__/memory-payload'
import { backfillPlaceBrands } from './brand-backfill'

const seed = () =>
  memoryPayload({
    businesses: [
      {
        id: 1,
        name: 'Cedar House Batroun',
        city: 'batroun',
        category: 'food-and-beverage',
        subcategories: ['restaurants'],
        _status: 'published',
      },
      {
        id: 2,
        name: 'Cedar House Jbeil',
        branchOf: 1,
        category: 'food-and-beverage',
        subcategories: ['restaurants'],
        _status: 'published',
      },
      {
        id: 3,
        name: 'Burger King Jounieh',
        category: 'food-and-beverage',
        subcategories: ['restaurants'],
        _status: 'published',
      },
      {
        id: 4,
        name: 'Draft Place',
        category: 'food-and-beverage',
        subcategories: ['restaurants'],
        _status: 'draft',
      },
      {
        id: 5,
        name: 'Has Brand',
        brand: 9,
        category: 'food-and-beverage',
        subcategories: ['restaurants'],
        _status: 'published',
      },
    ],
    brands: [{ id: 9, name: 'Burger King', slug: 'burger-king' }],
  })

const run = (payload: ReturnType<typeof seed>, apply: boolean) =>
  backfillPlaceBrands({ payload } as never, { apply })

describe('backfillPlaceBrands', () => {
  it('reports without writing', async () => {
    const payload = seed()
    const report = await run(payload, false)
    expect(report.created).toEqual([
      { listingId: 1, listing: 'Cedar House Batroun', brand: 'Cedar House' },
    ])
    expect(report.similar.map((s) => s.listingId)).toEqual([3])
    expect(payload.db.brands).toHaveLength(1)
  })

  it('creates the brand, and the branch joins it', async () => {
    const payload = seed()
    const report = await run(payload, true)
    const brand = payload.db.brands!.find((b) => b.name === 'Cedar House')!
    expect(brand.slug).toBe('cedar-house')
    const row = (id: number) => payload.db.businesses!.find((r) => r.id === id)!
    expect(row(1).brand).toBe(brand.id)
    expect(row(2).brand).toBe(brand.id)
    expect(report.joined).toEqual([
      { listingId: 2, listing: 'Cedar House Jbeil', brandId: brand.id },
    ])
    expect(row(3).brand).toBeUndefined()
    expect(row(4).brand).toBeUndefined()
  })
})
