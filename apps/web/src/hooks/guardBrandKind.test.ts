import { describe, expect, it } from 'vitest'
import { APIError } from 'payload'
import { memoryPayload } from '../lib/__fixtures__/memory-payload'
import { guardBrandKind } from './guardBrandKind'

/** One kind of place per brand (11 December 2026). */

const payload = () =>
  memoryPayload({
    businesses: [
      { id: 1, name: 'Bella Hamra', category: 'food-and-beverage', brand: 4 },
      { id: 2, name: 'Sea Hotel', category: 'hospitality', brand: 9 },
      { id: 3, name: 'Bella Jounieh', category: 'food-and-beverage' },
      { id: 5, name: 'Bella Rooms', category: 'hospitality' },
    ],
  })

const run = (
  db: ReturnType<typeof payload>,
  data: Record<string, unknown>,
  originalDoc: Record<string, unknown>,
) => guardBrandKind({ data, originalDoc, req: { payload: db } } as never)

describe('guardBrandKind', () => {
  it('lets a restaurant join a restaurant brand', async () => {
    const db = payload()
    await expect(run(db, { brand: 4 }, { id: 3, category: 'food-and-beverage' })).resolves.toEqual({
      brand: 4,
    })
  })

  it('refuses a hotel in a restaurant brand, naming the other listing', async () => {
    const db = payload()
    await expect(run(db, { brand: 4 }, { id: 5, category: 'hospitality' })).rejects.toThrow(
      APIError,
    )
    await expect(run(db, { brand: 4 }, { id: 5, category: 'hospitality' })).rejects.toThrow(
      /Bella Hamra/,
    )
  })

  it('refuses changing the kind of a listing inside a brand of another kind', async () => {
    const db = payload()
    await expect(
      run(db, { category: 'hospitality' }, { id: 6, category: 'food-and-beverage', brand: 4 }),
    ).rejects.toThrow(/one kind/i)
  })

  it('leaves alone saves that change neither, and listings with no brand', async () => {
    const db = payload()
    expect(
      await run(db, { name: 'x' }, { id: 1, category: 'food-and-beverage', brand: 4 }),
    ).toEqual({ name: 'x' })
    expect(await run(db, { brand: null }, { id: 1, brand: 4 })).toEqual({ brand: null })
  })
})
