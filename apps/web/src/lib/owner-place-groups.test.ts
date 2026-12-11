import { describe, expect, it } from 'vitest'
import { placeGroups } from './owner-place-groups'

const l = (id: number, name: string, brandId: number | null, branchOf: number | null = null) => ({
  id,
  name,
  brandId,
  branchOf,
})

describe('placeGroups', () => {
  it('puts the main place first, a branch in review under its source, a new place on its own', () => {
    const groups = placeGroups([
      {
        brand: { id: 4, name: 'Cedar House', slug: 'cedar-house' } as never,
        listings: [l(2, 'Cedar House Jbeil', 4, 1), l(1, 'Cedar House Batroun', 4)],
      },
      { brand: null, listings: [l(3, 'Cedar House Tyre', null, 1), l(5, 'Sea Rock', null)] },
    ])
    expect(groups.map((g) => [g.title, g.pending, g.listings.map((x) => x.id)])).toEqual([
      ['Cedar House', false, [1, 2, 3]],
      ['Sea Rock', true, [5]],
    ])
  })
})
