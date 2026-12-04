import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  cache: (fn: unknown) => fn,
}))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('../payload.config', () => ({ default: {} }))
vi.mock('./db', () => ({ rawDb: vi.fn() }))

import { buildListingWhere } from './listings'

const payload = {} as never

describe('buildListingWhere bookable', () => {
  it('book: booking.enabled equals true', async () => {
    const where = await buildListingWhere(payload, { subcategory: 'restaurants', bookable: 'book' })
    expect(where['booking.enabled']).toEqual({ equals: true })
  })

  it('walk-in on restaurants: not equals true, so a listing with no booking group matches', async () => {
    const where = await buildListingWhere(payload, {
      subcategory: 'restaurants',
      bookable: 'walk-in',
    })
    expect(where['booking.enabled']).toEqual({ not_equals: true })
  })

  it('walk-in is ignored outside restaurants', async () => {
    for (const subcategory of ['cafes', 'hotels', undefined]) {
      const where = await buildListingWhere(payload, { subcategory, bookable: 'walk-in' })
      expect(where['booking.enabled']).toBeUndefined()
    }
  })

  it('no choice leaves booking alone', async () => {
    const where = await buildListingWhere(payload, { subcategory: 'restaurants' })
    expect(where['booking.enabled']).toBeUndefined()
  })
})
