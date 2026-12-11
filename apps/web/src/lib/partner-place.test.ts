import { describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('./session', () => ({ currentOwner: async () => null, ownerListings: async () => [] }))

const { inPlace, pickPlace, safeNext } = await import('./partner-place')

/** Which place the owner dashboard shows (11 December 2026). */
describe('pickPlace', () => {
  it('is null with fewer than two places (no tabs, nothing narrowed)', () => {
    expect(pickPlace([], '1')).toBeNull()
    expect(pickPlace([7], '7')).toBeNull()
  })
  it('keeps a chosen place the owner has, else the first', () => {
    expect(pickPlace([7, 9], '9')).toBe('9')
    expect(pickPlace([7, 9], '42')).toBe('7')
    expect(pickPlace([7, 9], undefined)).toBe('7')
  })
})

describe('safeNext', () => {
  it('only goes back to a dashboard path on this site', () => {
    expect(safeNext('/en/partner/scans')).toBe('/en/partner/scans')
    expect(safeNext('/partner')).toBe('/partner')
    expect(safeNext('https://evil.example/partner')).toBe('/partner')
    expect(safeNext('//evil.example/partner')).toBe('/partner')
    expect(safeNext('/en/account')).toBe('/partner')
    expect(safeNext(null)).toBe('/partner')
  })
})

describe('inPlace', () => {
  it('keeps rows of the chosen place', () => {
    expect(inPlace([{ id: 1 }, { id: 2 }], ['2'])).toEqual([{ id: 2 }])
  })
})
