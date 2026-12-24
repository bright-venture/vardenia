import type { BookingStatus } from './booking'

/**
 * After a visit: the venue enters the bill, the guest scans a QR to approve it.
 *
 * Two 24-hour windows follow. If the guest never scans, the booking completes
 * by itself 24 hours after the bill was entered. Once it is completed (by the
 * scan or by default) the guest has 24 hours to report a problem.
 *
 * Pure, and the clock is an argument, like the rest of this package.
 */

/** Hours after the bill is entered before an unscanned booking completes by itself. */
export const CONFIRM_WITHIN_HOURS = 24

/** Hours after completion during which the guest may report a problem. */
export const REPORT_WITHIN_HOURS = 24

const HOUR_MS = 3_600_000

/**
 * Why a guest reports a problem (18 December 2026). They pick one:
 * - `did-not-come`: the guest says they never came. If the team sides with the
 *   guest nothing is billed; if with the venue, the venue's amount is billed.
 * - `amount-differs`: the guest says the bill is wrong and types what they
 *   paid. If the team sides with the guest that amount is billed; if with the
 *   venue, the venue's amount.
 */
export const PROBLEM_REASONS = ['did-not-come', 'amount-differs'] as const
export type ProblemReason = (typeof PROBLEM_REASONS)[number]

export const isProblemReason = (value: unknown): value is ProblemReason =>
  typeof value === 'string' && (PROBLEM_REASONS as readonly string[]).includes(value)

/**
 * The reasons a guest may give for this visit (24 December 2026).
 *
 * A guest who scanned the code was there: only the signed-in account that booked
 * can confirm by scan, so "I did not come" is left out and the amount is what is
 * left to dispute, whatever the bill. A visit nobody scanned was completed on the
 * venue's word alone, so "I did not come" applies, and the amount too unless the
 * bill is the price agreed when booking (`fixedBill`, a nightlife package).
 */
export function problemReasonsFor(visit: {
  scanned: boolean
  fixedBill: boolean
}): readonly ProblemReason[] {
  if (visit.scanned) return ['amount-differs']
  return visit.fixedBill ? ['did-not-come'] : PROBLEM_REASONS
}

/**
 * Where a visit stands in the confirmation flow.
 *
 * - `before-bill`: confirmed, no bill entered yet (the visit may or may not have ended).
 * - `awaiting-scan`: confirmed, a bill is entered, the guest has not approved it.
 * - `confirmed`: completed with `visitConfirmedAt` recorded, whether the guest
 *   scanned or the booking auto-completed (both stamp it).
 * - `closed`: anything else (cancelled, no-show, pending, or an older completed
 *   booking that has no `visitConfirmedAt`).
 */
export type VisitStage = 'before-bill' | 'awaiting-scan' | 'confirmed' | 'closed'

const hasAmount = (amount: number | null | undefined): amount is number =>
  typeof amount === 'number' && Number.isFinite(amount) && amount > 0

export function visitStage(
  facts: {
    status: BookingStatus
    end: Date
    amount: number | null | undefined
    visitConfirmedAt: Date | null | undefined
  },
  // The stage is decided by recorded facts alone; `now` is part of the shape
  // every rule here shares, so callers pass the same clock to all of them.
  _now: Date,
): VisitStage {
  if (facts.status === 'confirmed') {
    return hasAmount(facts.amount) ? 'awaiting-scan' : 'before-bill'
  }
  if (facts.status === 'completed' && facts.visitConfirmedAt) return 'confirmed'
  return 'closed'
}

/**
 * Whether an unscanned booking should now complete by itself: confirmed, a
 * bill above zero, entered at least `CONFIRM_WITHIN_HOURS` ago, not approved.
 */
export function shouldAutoComplete(
  facts: {
    status: BookingStatus
    amount: number | null | undefined
    amountEnteredAt: Date | null | undefined
    visitConfirmedAt: Date | null | undefined
  },
  now: Date,
): boolean {
  if (facts.status !== 'confirmed' || facts.visitConfirmedAt) return false
  if (!hasAmount(facts.amount)) return false
  const entered = facts.amountEnteredAt?.getTime()
  if (typeof entered !== 'number' || !Number.isFinite(entered)) return false
  return entered + CONFIRM_WITHIN_HOURS * HOUR_MS <= now.getTime()
}

/**
 * Whether the guest may still report a problem: completed, approved less than
 * `REPORT_WITHIN_HOURS` ago, and not reported already.
 */
export function canReportProblem(
  facts: {
    status: BookingStatus
    visitConfirmedAt: Date | null | undefined
    problemReportedAt: Date | null | undefined
  },
  now: Date,
): boolean {
  if (facts.status !== 'completed' || facts.problemReportedAt) return false
  const confirmed = facts.visitConfirmedAt?.getTime()
  if (typeof confirmed !== 'number' || !Number.isFinite(confirmed)) return false
  return confirmed + REPORT_WITHIN_HOURS * HOUR_MS > now.getTime()
}
