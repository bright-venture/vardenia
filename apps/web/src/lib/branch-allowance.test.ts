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
  const ids = (a: { branches: OwnedListing[] }) => a.branches.map((b) => b.id)

  it('lists the branches of one brand, oldest first, never the restaurant itself', () => {
    expect(ids(allowanceFor([restaurant(1)], 'l:1'))).toEqual([])
    const owned = [
      restaurant(1),
      branch(2, 1),
      branch(3, 1),
      branch(4, 1, { submission: { plan: 'website' } }),
    ]
    expect(ids(allowanceFor(owned, 'l:1'))).toEqual([2, 3, 4])
  })

  it('keeps a branch with its brand when the brand is made on publish', () => {
    // Branch 2 was published and got brand 9, which the source joined.
    const owned = [restaurant(1, 9), branch(2, 1, { brand: 9 }), branch(3, 1)]
    expect(ids(allowanceFor(owned, 'b:9'))).toEqual([2, 3])
  })

  it('leaves out turned-down or unpaid branches', () => {
    const owned = [
      restaurant(1),
      branch(2, 1, { submission: { status: 'rejected' } }),
      branch(3, 1, { submission: { status: 'abandoned' } }),
      branch(4, 1, { submission: { status: 'lapsed' } }),
    ]
    expect(ids(allowanceFor(owned, 'l:1'))).toEqual([])
  })

  it('groups per brand: another restaurant has its own list', () => {
    const owned = [restaurant(1, 9), branch(2, 1), branch(3, 1), restaurant(5, 7), branch(6, 5)]
    const all = allowances(owned)
    expect(ids(all.find((a) => a.key === 'b:9')!)).toEqual([2, 3])
    expect(ids(all.find((a) => a.key === 'b:7')!)).toEqual([6])
  })
})
