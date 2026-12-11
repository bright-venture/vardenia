import { describe, expect, it } from 'vitest'
import { allowanceFor, allowances, familyKey, type OwnedListing } from './branch-allowance'

const restaurant = (id: number, brand: number | null = null): OwnedListing => ({ id, brand })
const branch = (id: number, branchOf: number, extra: Partial<OwnedListing> = {}): OwnedListing => ({
  id,
  branchOf,
  brand: null,
  submission: { status: 'pending' },
  ...extra,
})

describe('familyKey', () => {
  it('counts a published branch under its brand', () => {
    const owned = [restaurant(1, 9), branch(2, 1, { brand: 9 })]
    const byId = new Map(owned.map((l) => [String(l.id), l]))
    expect(familyKey(owned[1]!, byId)).toBe('b:9')
  })

  it('counts a branch in review under its source brand, or the source itself', () => {
    const owned = [restaurant(1, 9), branch(2, 1), restaurant(3), branch(4, 3)]
    const byId = new Map(owned.map((l) => [String(l.id), l]))
    expect(familyKey(owned[1]!, byId)).toBe('b:9')
    expect(familyKey(owned[3]!, byId)).toBe('l:3')
  })
})

describe('allowanceFor', () => {
  it('gives two free branches, then paid ones', () => {
    const none = allowanceFor([restaurant(1)], 'l:1', 2)
    expect(none).toMatchObject({ freeUsed: 0, extra: 0, nextIsPaid: false })

    const one = allowanceFor([restaurant(1), branch(2, 1)], 'l:1', 2)
    expect(one).toMatchObject({ freeUsed: 1, extra: 0, nextIsPaid: false })

    const two = allowanceFor([restaurant(1), branch(2, 1), branch(3, 1)], 'l:1', 2)
    expect(two).toMatchObject({ freeUsed: 2, extra: 0, nextIsPaid: true })

    const three = allowanceFor(
      [
        restaurant(1),
        branch(2, 1),
        branch(3, 1),
        branch(4, 1, { submission: { plan: 'website' } }),
      ],
      'l:1',
      2,
    )
    expect(three).toMatchObject({ freeUsed: 2, extra: 1, nextIsPaid: true })
  })

  it('keeps counting when the brand is made on publish', () => {
    // Branch 2 was published and got brand 9, which the source joined.
    const owned = [restaurant(1, 9), branch(2, 1, { brand: 9 }), branch(3, 1)]
    expect(allowanceFor(owned, 'b:9', 2)).toMatchObject({ freeUsed: 2, nextIsPaid: true })
  })

  it('does not count turned-down or unpaid branches, nor the restaurant itself', () => {
    const owned = [
      restaurant(1),
      branch(2, 1, { submission: { status: 'rejected' } }),
      branch(3, 1, { submission: { status: 'abandoned' } }),
      branch(4, 1, { submission: { status: 'lapsed' } }),
    ]
    expect(allowanceFor(owned, 'l:1', 2)).toMatchObject({ freeUsed: 0, nextIsPaid: false })
  })

  it('counts per brand: another restaurant has its own free branches', () => {
    const owned = [restaurant(1, 9), branch(2, 1), branch(3, 1), restaurant(5, 7), branch(6, 5)]
    const all = allowances(owned, 2)
    expect(all.find((a) => a.key === 'b:9')).toMatchObject({ freeUsed: 2, nextIsPaid: true })
    expect(all.find((a) => a.key === 'b:7')).toMatchObject({ freeUsed: 1, nextIsPaid: false })
  })

  it('follows the Settings number of free branches', () => {
    expect(allowanceFor([restaurant(1), branch(2, 1)], 'l:1', 0).nextIsPaid).toBe(true)
    expect(allowanceFor([restaurant(1), branch(2, 1)], 'l:1', 3).nextIsPaid).toBe(false)
  })
})
