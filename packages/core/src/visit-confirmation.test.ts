import { describe, expect, it } from 'vitest'
import {
  CONFIRM_WITHIN_HOURS,
  PROBLEM_REASONS,
  isProblemReason,
  REPORT_WITHIN_HOURS,
  canReportProblem,
  problemReasonsFor,
  shouldAutoComplete,
  visitStage,
} from './visit-confirmation'

const NOW = new Date('2026-12-20T12:00:00Z')
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000)
const end = minutesAgo(30)

describe('windows', () => {
  it('are 24 hours', () => {
    expect(CONFIRM_WITHIN_HOURS).toBe(24)
    expect(REPORT_WITHIN_HOURS).toBe(24)
  })
})

describe('visitStage', () => {
  it('is before-bill while confirmed with no amount, ended or not', () => {
    expect(
      visitStage({ status: 'confirmed', end, amount: null, visitConfirmedAt: null }, NOW),
    ).toBe('before-bill')
    expect(
      visitStage(
        { status: 'confirmed', end: minutesAgo(-60), amount: undefined, visitConfirmedAt: null },
        NOW,
      ),
    ).toBe('before-bill')
  })
  it('is awaiting-scan with an amount and no confirmation', () => {
    expect(visitStage({ status: 'confirmed', end, amount: 40, visitConfirmedAt: null }, NOW)).toBe(
      'awaiting-scan',
    )
  })
  it('is confirmed once completed with visitConfirmedAt', () => {
    expect(
      visitStage({ status: 'completed', end, amount: 40, visitConfirmedAt: minutesAgo(5) }, NOW),
    ).toBe('confirmed')
  })
  it('is closed for anything else', () => {
    expect(visitStage({ status: 'completed', end, amount: 40, visitConfirmedAt: null }, NOW)).toBe(
      'closed',
    )
    expect(visitStage({ status: 'no-show', end, amount: null, visitConfirmedAt: null }, NOW)).toBe(
      'closed',
    )
    expect(visitStage({ status: 'cancelled', end, amount: 40, visitConfirmedAt: null }, NOW)).toBe(
      'closed',
    )
    expect(visitStage({ status: 'pending', end, amount: null, visitConfirmedAt: null }, NOW)).toBe(
      'closed',
    )
  })
})

describe('shouldAutoComplete', () => {
  const base = {
    status: 'confirmed' as const,
    amount: 40,
    amountEnteredAt: null,
    visitConfirmedAt: null,
  }
  it('does nothing 23:59 after the bill, acts at 24:00', () => {
    expect(shouldAutoComplete({ ...base, amountEnteredAt: minutesAgo(24 * 60 - 1) }, NOW)).toBe(
      false,
    )
    expect(shouldAutoComplete({ ...base, amountEnteredAt: minutesAgo(24 * 60) }, NOW)).toBe(true)
  })
  it('needs a positive amount, an entry time, confirmed status and no scan', () => {
    const old = minutesAgo(48 * 60)
    expect(shouldAutoComplete({ ...base, amount: 0, amountEnteredAt: old }, NOW)).toBe(false)
    expect(shouldAutoComplete({ ...base, amount: null, amountEnteredAt: old }, NOW)).toBe(false)
    expect(shouldAutoComplete({ ...base, amountEnteredAt: null }, NOW)).toBe(false)
    expect(shouldAutoComplete({ ...base, status: 'completed', amountEnteredAt: old }, NOW)).toBe(
      false,
    )
    expect(
      shouldAutoComplete({ ...base, amountEnteredAt: old, visitConfirmedAt: minutesAgo(60) }, NOW),
    ).toBe(false)
  })
})

describe('problemReasonsFor', () => {
  it('never offers "did not come" to a guest who scanned, whatever the bill', () => {
    expect(problemReasonsFor({ scanned: true, fixedBill: false })).toEqual(['amount-differs'])
    expect(problemReasonsFor({ scanned: true, fixedBill: true })).toEqual(['amount-differs'])
  })
  it('offers both when nobody scanned, and only "did not come" for a bill as booked', () => {
    expect(problemReasonsFor({ scanned: false, fixedBill: false })).toEqual([...PROBLEM_REASONS])
    expect(problemReasonsFor({ scanned: false, fixedBill: true })).toEqual(['did-not-come'])
  })
})

describe('canReportProblem', () => {
  const base = { status: 'completed' as const, visitConfirmedAt: null, problemReportedAt: null }
  it('works at 23:59 after completion, refused at 24:01', () => {
    expect(canReportProblem({ ...base, visitConfirmedAt: minutesAgo(24 * 60 - 1) }, NOW)).toBe(true)
    expect(canReportProblem({ ...base, visitConfirmedAt: minutesAgo(24 * 60 + 1) }, NOW)).toBe(
      false,
    )
  })
  it('needs a completed, confirmed booking not yet reported', () => {
    const recent = minutesAgo(60)
    expect(canReportProblem({ ...base, visitConfirmedAt: null }, NOW)).toBe(false)
    expect(canReportProblem({ ...base, status: 'confirmed', visitConfirmedAt: recent }, NOW)).toBe(
      false,
    )
    expect(
      canReportProblem(
        { ...base, visitConfirmedAt: recent, problemReportedAt: minutesAgo(10) },
        NOW,
      ),
    ).toBe(false)
  })
})

describe('the reasons a guest can give', () => {
  it('are "did not come" and "amount differs", nothing else', () => {
    expect([...PROBLEM_REASONS]).toEqual(['did-not-come', 'amount-differs'])
    expect(isProblemReason('amount-differs')).toBe(true)
    expect(isProblemReason('rude staff')).toBe(false)
    expect(isProblemReason(undefined)).toBe(false)
  })
})
