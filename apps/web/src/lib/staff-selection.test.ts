import { describe, expect, it } from 'vitest'
import { isStaffSelection, staffSummary, validStaffCount } from './staff-selection'

describe('event staff requests', () => {
  it('supports both roles together and the two original choices', () => {
    expect(['hostesses', 'waiters', 'both'].every(isStaffSelection)).toBe(true)
    expect(isStaffSelection('other')).toBe(false)
  })

  it('allows omitted headcounts and whole numbers in range', () => {
    expect([undefined, null, 1, 5000].every(validStaffCount)).toBe(true)
    expect([0, -1, 1.5, 5001, '2'].some(validStaffCount)).toBe(false)
  })

  it('uses the supplied role labels and keeps counts beside their roles', () => {
    expect(staffSummary({ role: 'both', hostessCount: 2, waiterCount: 3 }, 'H', 'W')).toBe(
      'H (2) · W (3)',
    )
    expect(staffSummary({ role: 'both', waiterCount: 3 }, 'H', 'W')).toBe('H · W (3)')
    expect(staffSummary({ role: 'hostesses' }, 'H', 'W')).toBe('H')
    expect(staffSummary({ role: 'waiters' }, 'H', 'W')).toBe('W')
  })
})
