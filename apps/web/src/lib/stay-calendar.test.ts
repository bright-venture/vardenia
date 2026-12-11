import { describe, expect, it } from 'vitest'
import { monthGrid, stayClash } from './stay-calendar'

describe('monthGrid', () => {
  it('starts on Monday, with blanks before the 1st', () => {
    // 1 December 2026 is a Tuesday.
    const grid = monthGrid('2026-12')
    expect(grid[0]).toBeNull()
    expect(grid[1]).toBe('2026-12-01')
    expect(grid.at(-1)).toBe('2026-12-31')
    expect(grid.filter(Boolean)).toHaveLength(31)
  })
  it('has no blank when the month starts on Monday', () => {
    expect(monthGrid('2027-02')[0]).toBe('2027-02-01')
    expect(monthGrid('2027-02').filter(Boolean)).toHaveLength(28)
  })
})

describe('stayClash', () => {
  const taken = new Set(['2026-12-14'])
  it('is true when a night of the stay is taken', () => {
    expect(stayClash(taken, '2026-12-13', 2)).toBe(true)
  })
  it('is false when the taken night is the check-out day', () => {
    expect(stayClash(taken, '2026-12-12', 2)).toBe(false)
  })
  it('is false with no check-in', () => {
    expect(stayClash(taken, '', 3)).toBe(false)
  })
})
