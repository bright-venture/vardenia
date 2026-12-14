/**
 * What a staff request asks for (14 December 2026): hostesses or waiters from
 * Event Staff, or a wedding planner from the Weddings page. All three are one
 * collection (staff-requests), so the account page, the guest's cancel, the
 * team's emails and the admin work the same for each.
 */

export const STAFF_REQUEST_ROLES = ['hostesses', 'waiters', 'wedding-planner'] as const
export type StaffRequestRole = (typeof STAFF_REQUEST_ROLES)[number]

/** The Weddings page's request. */
export const WEDDING_ROLE: StaffRequestRole = 'wedding-planner'

export const isWeddingRequest = (role: unknown): boolean => role === WEDDING_ROLE

/** The admin's and the team emails' name for it, in English. */
export function teamRoleLabel(role: unknown): string {
  return role === 'waiters' ? 'Waiters' : role === WEDDING_ROLE ? 'Wedding planner' : 'Hostesses'
}

/** "A guest asked for ..." in the team's emails. */
export function teamRoleAsk(role: unknown): string {
  return role === 'waiters' ? 'waiters' : role === WEDDING_ROLE ? 'a wedding planner' : 'hostesses'
}

/** The eventStaff message key naming it for the guest. */
export function roleMessageKey(
  role: unknown,
): 'role_hostesses' | 'role_waiters' | 'role_wedding-planner' {
  return role === 'waiters'
    ? 'role_waiters'
    : role === WEDDING_ROLE
      ? 'role_wedding-planner'
      : 'role_hostesses'
}
