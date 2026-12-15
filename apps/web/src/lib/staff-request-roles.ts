import { staffSummary } from './staff-selection'

/**
 * What a staff request asks for (14 December 2026): hostesses or waiters from
 * Event Staff, or a wedding planner from the Weddings page. Since Ali's
 * combined form (14 December 2026) a guest can also ask for both hostesses and
 * waiters in one request, with optional headcounts. All four are one
 * collection (staff-requests), so the account page, the guest's cancel, the
 * team's emails and the admin work the same for each.
 */

export const STAFF_REQUEST_ROLES = ['hostesses', 'waiters', 'both', 'wedding-planner'] as const
export type StaffRequestRole = (typeof STAFF_REQUEST_ROLES)[number]

/** The Weddings page's request. */
export const WEDDING_ROLE: StaffRequestRole = 'wedding-planner'

export const isWeddingRequest = (role: unknown): boolean => role === WEDDING_ROLE

/** A request, or the parts of it that say what was asked for. */
export type StaffRequestAsk = { role?: unknown; hostessCount?: unknown; waiterCount?: unknown }

/** The admin's and the team emails' name for it, in English: "Hostesses (10) · Waiters (5)". */
export function teamRoleLabel(request: StaffRequestAsk): string {
  return isWeddingRequest(request.role)
    ? 'Wedding planner'
    : staffSummary(request, 'Hostesses', 'Waiters')
}

/** "A guest asked for ..." in the team's emails. */
export function teamRoleAsk(request: StaffRequestAsk): string {
  return isWeddingRequest(request.role)
    ? 'a wedding planner'
    : staffSummary(request, 'hostesses', 'waiters').replace(' · ', ' and ')
}

type RoleKey = 'role_hostesses' | 'role_waiters' | 'role_wedding-planner'

/** The guest's name for it, from the eventStaff messages. */
export function guestRoleLabel(request: StaffRequestAsk, t: (key: RoleKey) => string): string {
  return isWeddingRequest(request.role)
    ? t('role_wedding-planner')
    : staffSummary(request, t('role_hostesses'), t('role_waiters'))
}
