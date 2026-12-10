import { describe, expect, it } from 'vitest'
import {
  firstPackageArrival,
  packageAllowsArrival,
  stayNightOptions,
  stayPartyOptions,
} from './stay-choices'

const weekendPack = {
  nights: 2,
  arrivalDay: 5,
  availableFrom: '2027-01-01',
  availableTo: '2027-03-15',
}
const noRules = { nights: null, arrivalDay: null, availableFrom: null, availableTo: null }

describe('stay choices (10 December 2026)', () => {
  it('offers nights from the minimum stay, or exactly a package', () => {
    expect(stayNightOptions([1, 2, 3, 4], { minNights: 2, maxGuests: null }, null)).toEqual([
      2, 3, 4,
    ])
    expect(stayNightOptions([1, 2, 3], null, weekendPack)).toEqual([2])
    expect(stayNightOptions([1, 2], { minNights: 9, maxGuests: null }, noRules)).toEqual([1, 2])
  })

  it('offers people up to the owner maximum', () => {
    expect(stayPartyOptions(1, 20, { minNights: null, maxGuests: 8 })).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ])
    expect(stayPartyOptions(1, 3, null)).toEqual([1, 2, 3])
  })

  it('allows only a package arrival day within its dates', () => {
    expect(packageAllowsArrival(weekendPack, '2027-01-08', 2)).toBe(true)
    expect(packageAllowsArrival(weekendPack, '2027-01-04', 2)).toBe(false) // a Monday
    expect(packageAllowsArrival(weekendPack, '2026-12-18', 2)).toBe(false) // before the dates
    expect(packageAllowsArrival(weekendPack, '2027-03-19', 2)).toBe(false) // after
    expect(packageAllowsArrival(noRules, '2027-01-04', 2)).toBe(true)
  })

  it('finds the first arrival a package allows', () => {
    expect(firstPackageArrival(weekendPack, 2, '2026-12-11', '2027-12-11')).toBe('2027-01-01')
    expect(firstPackageArrival(weekendPack, 2, '2027-03-14', '2027-12-11')).toBeNull()
  })
})
