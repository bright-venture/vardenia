import { describe, expect, it } from 'vitest'
import { guestRoleLabel, teamRoleAsk, teamRoleLabel } from './staff-request-roles'

// The four kinds of request after merging Ali's combined Event Staff form with
// the Weddings page (15 December 2026).
const t = (key: string) =>
  ({
    role_hostesses: 'Hostesses',
    role_waiters: 'Waiters',
    'role_wedding-planner': 'Wedding planner',
  })[key] ?? key

describe('staff request names', () => {
  it('names a wedding planner request, never as hostesses', () => {
    const request = { role: 'wedding-planner' }
    expect(teamRoleLabel(request)).toBe('Wedding planner')
    expect(teamRoleAsk(request)).toBe('a wedding planner')
    expect(guestRoleLabel(request, t)).toBe('Wedding planner')
  })

  it('names both, with headcounts when the guest gave them', () => {
    expect(teamRoleLabel({ role: 'both' })).toBe('Hostesses · Waiters')
    expect(teamRoleLabel({ role: 'both', hostessCount: 10, waiterCount: 5 })).toBe(
      'Hostesses (10) · Waiters (5)',
    )
    expect(teamRoleAsk({ role: 'both' })).toBe('hostesses and waiters')
    expect(guestRoleLabel({ role: 'both' }, t)).toBe('Hostesses · Waiters')
  })

  it('names a single role as before', () => {
    expect(teamRoleLabel({ role: 'waiters' })).toBe('Waiters')
    expect(teamRoleAsk({ role: 'hostesses' })).toBe('hostesses')
    expect(guestRoleLabel({ role: 'waiters' }, t)).toBe('Waiters')
  })
})
