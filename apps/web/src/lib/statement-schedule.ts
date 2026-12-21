import type { Payload } from 'payload'
import { previousPeriod, statementReadyOn } from '@vardenia/core'
import { beirutDate } from './beirut'
import { drawUpStatements, type DrawUpResult } from './statements'

/**
 * Drawing up last month's statements by itself, on the day they can first be.
 *
 * That day is the 8th (core/booking-fees: STATEMENT_DAY), and it is read from
 * there, so shortening the window later moves this with it; nothing here names
 * the 8th. The daily retention job calls this (app/booking/retention), as it
 * does for the lapsed-contract check, because each scheduled function costs
 * Netlify credits on every run.
 *
 * Only ON that day, never after: drawing up again adds bills for venues still
 * missing one, and a bill appearing days later, after the team has read the
 * drafts, would surprise them. If the run fails the error is reported, and staff
 * can still press "Prepare the bills" in Commissions, which does the same.
 *
 * Drafts only. The team reads them and sends them; a venue sees nothing yet.
 */

/** The month to draw up today (Beirut), or null when today is not its day. */
export function dueStatementPeriod(now: Date = new Date()): string | null {
  const today = beirutDate(now)
  const period = previousPeriod(today)
  return statementReadyOn(period) === today ? period : null
}

export async function drawUpDueStatements(
  payload: Payload,
  now: Date = new Date(),
): Promise<DrawUpResult | null> {
  const period = dueStatementPeriod(now)
  if (!period) return null
  return drawUpStatements(payload, period, now)
}
