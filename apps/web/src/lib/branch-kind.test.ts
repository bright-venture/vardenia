import { describe, expect, it } from 'vitest'
import {
  brandKey,
  isBranchListing,
  isFreeBranch,
  isPaidBranch,
  isSimilarBrand,
  brandNameFor,
} from './branch-kind'

describe('isBranchListing', () => {
  it('knows a branch by branchOf', () => {
    expect(isBranchListing({ branchOf: 12 })).toBe(true)
    expect(isBranchListing({ branchOf: { id: 12 } })).toBe(true)
  })

  it('knows a branch sent before branchOf existed (bella-ashrafie)', () => {
    expect(
      isBranchListing({
        brand: 4,
        issue: null,
        submission: { submittedAt: '2026-12-01', plan: null },
      }),
    ).toBe(true)
  })

  it('leaves the public forms alone: they always set a plan', () => {
    expect(
      isBranchListing({ brand: 4, submission: { submittedAt: '2026-12-01', plan: 'website' } }),
    ).toBe(false)
    expect(isBranchListing({ submission: { submittedAt: '2026-12-01', plan: 'magazine' } })).toBe(
      false,
    )
    expect(isBranchListing({ brand: 4, issue: 3, submission: { submittedAt: '2026-12-01' } })).toBe(
      false,
    )
    expect(isBranchListing({ brand: 4 })).toBe(false)
    expect(isBranchListing(null)).toBe(false)
  })

  it('tells a free branch from a paid extra one', () => {
    expect(isFreeBranch({ branchOf: 1, submission: {} })).toBe(true)
    expect(isPaidBranch({ branchOf: 1, submission: {} })).toBe(false)
    expect(isFreeBranch({ branchOf: 1, submission: { plan: 'website' } })).toBe(false)
    expect(isPaidBranch({ branchOf: 1, submission: { plan: 'website' } })).toBe(true)
    expect(isPaidBranch({ submission: { plan: 'website', submittedAt: 'x' } })).toBe(false)
  })
})

describe('isSimilarBrand', () => {
  it('ignores case, accents, spaces and punctuation', () => {
    expect(brandKey('Burgér-King!')).toBe('burgerking')
    expect(isSimilarBrand('Burger King', 'BURGER-KING')).toBe(true)
  })

  it('matches a restaurant named after the brand and its town', () => {
    expect(isSimilarBrand('Burger King', 'Burger King Beit Mery')).toBe(true)
    expect(isSimilarBrand('Burger King Lebanon', 'Burger King')).toBe(true)
  })

  it('keeps different names apart, and very short ones exact', () => {
    expect(isSimilarBrand('Burger King', 'Bella')).toBe(false)
    expect(isSimilarBrand('Bo', 'Bossa Nova')).toBe(false)
    expect(isSimilarBrand('Burger King', 'Bu')).toBe(false)
    expect(isSimilarBrand('Bo', 'BO')).toBe(true)
    expect(isSimilarBrand('', 'Bella')).toBe(false)
  })

  it('works in Arabic', () => {
    expect(isSimilarBrand('برغر كينغ', 'برغر كينغ جونية')).toBe(true)
  })
})

describe('brandNameFor', () => {
  it('drops a trailing town, keeps a name that is only a town', () => {
    expect(brandNameFor('Cedar House Batroun', ['Batroun', 'North'])).toBe('Cedar House')
    expect(brandNameFor('Cedar House - Batroun', ['Batroun'])).toBe('Cedar House')
    expect(brandNameFor('Batroun', ['Batroun'])).toBe('Batroun')
    expect(brandNameFor('Batroun Cafe', ['Batroun'])).toBe('Batroun Cafe')
    expect(brandNameFor('  Bella  ', [''])).toBe('Bella')
  })
})
