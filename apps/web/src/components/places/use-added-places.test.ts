import { describe, expect, it } from 'vitest'
import type { AddedPlace } from './form-model'
import { addedPlaceQuery, placeIsFree } from './use-added-places'
import type { NumbersIssue } from './use-place-numbers'

const place = (over: Partial<AddedPlace> = {}): AddedPlace => ({
  issue: { issueId: 5, title: 'Metn', coverage: 'all-lebanon', governorate: null } as never,
  governorate: 'matn',
  city: '',
  layout: 'half-page',
  number: 12,
  description: '',
  price: 100,
  currency: 'USD',
  ...over,
})

const issues = (numbers: number[]): NumbersIssue[] => [
  {
    issueId: 5,
    issueTitle: '',
    coverage: 'all-lebanon',
    from: 1,
    to: 90,
    taken: [],
    currency: 'USD',
    layouts: [
      {
        layout: 'half-page',
        price: 100,
        downpaymentAmount: 30,
        free: numbers.length,
        slots: numbers.map((number) => ({ number, page: 3, position: 1, lastPage: 3 })),
      },
    ],
  },
]

describe('placeIsFree', () => {
  it('is free while the number is still offered in its layout', () => {
    expect(placeIsFree(issues([11, 12]), place())).toBe(true)
  })
  it('is not free once the number is gone, or its layout, or its issue', () => {
    expect(placeIsFree(issues([11]), place())).toBe(false)
    expect(placeIsFree(issues([12]), place({ layout: 'full-page' }))).toBe(false)
    expect(placeIsFree([], place())).toBe(false)
  })
})

describe('addedPlaceQuery', () => {
  it('asks an All Lebanon issue by governorate and a one-governorate issue by city', () => {
    expect(addedPlaceQuery(place())).toEqual({ issueId: 5, governorate: 'matn' })
    const city = place({
      issue: { issueId: 6, title: '', coverage: 'governorate', governorate: 'matn' } as never,
      city: 'broummana',
    })
    expect(addedPlaceQuery(city)).toEqual({ issueId: 6, city: 'broummana' })
  })
})
