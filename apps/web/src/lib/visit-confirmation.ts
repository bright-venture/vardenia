import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Payload } from 'payload'
import {
  canReportProblem,
  CONFIRM_WITHIN_HOURS,
  billChangeOf,
  billIsAsBooked,
  type BillChange,
  isProblemReason,
  shouldAutoComplete,
  visitStage,
  type BookingStatus,
} from '@vardenia/core'
import { isLocale, type Locale } from '@vardenia/i18n'
import { siteOrigin } from './auth-email'
import { alertTeam, bookingIdFromToken } from './attendance'
import { reportError } from './report'
import { sendVisitEmail } from './visit-email'

/**
 * The owner's QR code and the guest's scan (visit-confirmation, 8 December 2026).
 *
 * The code carries a token signed for one booking, the exact amount in cents and
 * the instant the owner entered that amount. Changing the amount re-stamps
 * `amountEnteredAt`, so the old code stops working by itself.
 *
 * The token proves the code is ours; it is not a permission. Whoever scans must
 * be signed in as the booking's own customer (confirmVisit checks), so a link
 * preview or a stranger changes nothing.
 */

// The `:visit` purpose keeps this signature apart from the attendance token's
// (`:attendance`): neither can be presented as the other.
const sign = (payloadText: string) =>
  createHmac('sha256', `${process.env.PAYLOAD_SECRET || 'vardenia-development-only'}:visit`)
    .update(payloadText)
    .digest('base64url')
    .slice(0, 24)

export function visitToken(booking: {
  id: number | string
  amount: number
  amountEnteredAt: string
}): string {
  const text = `${String(booking.id)}.${Math.round(booking.amount * 100)}.${new Date(booking.amountEnteredAt).getTime()}`
  return `${text}.${sign(text)}`
}

/** What a token names, or null when it was not ours. */
export function readVisitToken(
  token: string,
): { id: number; cents: number; enteredAt: number } | null {
  const parts = token.split('.')
  if (parts.length !== 4) return null
  const [id, cents, at, mac] = parts as [string, string, string, string]
  if (!/^\d+$/.test(id) || !/^-?\d+$/.test(cents) || !/^\d+$/.test(at)) return null
  const expected = Buffer.from(sign(`${id}.${cents}.${at}`))
  const given = Buffer.from(mac)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return { id: Number(id), cents: Number(cents), enteredAt: Number(at) }
}

/** The page the QR code opens, in the guest's language. */
export function visitConfirmUrl(token: string, locale: Locale): string {
  const prefix = locale === 'en' ? '' : `/${locale}`
  return `${siteOrigin()}${prefix}/confirm/${token}`
}

/**
 * The address the owner's QR code carries for a booking row, or null when the
 * row has no usable bill yet. In the guest's own language (the booking's
 * `locale`), not the owner's, since the guest is the one who opens it; the
 * owner's page language is only the fallback for a row without one.
 */
export function visitQrUrl(
  row: {
    id: number | string
    amount?: number | null
    amountEnteredAt?: string | null
    locale?: string | null
  },
  fallback: Locale,
): string | null {
  if (typeof row.amount !== 'number' || !row.amountEnteredAt) return null
  const locale = isLocale(String(row.locale ?? '')) ? (row.locale as Locale) : fallback
  return visitConfirmUrl(
    visitToken({ id: row.id, amount: row.amount, amountEnteredAt: row.amountEnteredAt }),
    locale,
  )
}

export type ConfirmOutcome =
  | {
      ok: true
      amount: number
      businessName: string
      already: boolean
      /** The bill is the price it was booked at: no amount to dispute. */
      fixedBill: boolean
      /** The booked price and why the bill is another figure. */
      billChange: BillChange | null
    }
  | { ok: false; code: 'invalid' | 'not-yours' | 'stale' | 'not-awaiting' | 'error' }

interface Row {
  id: number
  status: BookingStatus
  end: string
  amount?: number | null
  amountEnteredAt?: string | null
  visitConfirmedAt?: string | null
  visitConfirmedBy?: 'scan' | 'auto' | null
  problemReportedAt?: string | null
  start?: string
  customer?: { id: number } | number | null
  business?: { id: number; name?: string | null } | number | null
}

/**
 * Records a visit from the guest's scan.
 *
 * Enforces here, not in the booking guard, that the booking is awaiting a scan:
 * confirmed, with a finite amount above zero and no confirmation yet. The write
 * is conditioned on the same facts. Payload's where-update is a find followed
 * by a per-id update, so two simultaneous scans can both pass the find; the
 * second then blocks on the booking's status row lock (guardBookingWrite) and,
 * once the first commits, is refused with a 409 that comes back in
 * `written.errors`. That is not a failure: the booking is re-read and, if it is
 * now completed, the answer is "already" (or "not awaiting" when it was the
 * 24 h job that completed it), with nothing reported and no second email.
 */
export async function confirmVisit({
  payload,
  token,
  customerId,
  now,
}: {
  payload: Payload
  token: string
  customerId: number
  now: Date
}): Promise<ConfirmOutcome> {
  const named = readVisitToken(token)
  if (!named) return { ok: false, code: 'invalid' }

  const load = async (): Promise<Row | null | 'error'> => {
    try {
      return (await payload.findByID({
        collection: 'bookings',
        id: named.id,
        depth: 1,
        overrideAccess: true,
      })) as unknown as Row | null
    } catch (error) {
      const e = error as { status?: number; name?: string }
      if (e?.status === 404 || e?.name === 'NotFound') return null
      await reportError(error, { source: 'visit.confirm-load', extra: { booking: named.id } })
      return 'error'
    }
  }
  const row = await load()
  if (row === 'error') return { ok: false, code: 'error' }
  if (!row) return { ok: false, code: 'invalid' }

  const owner = typeof row.customer === 'object' ? row.customer?.id : row.customer
  if (owner !== customerId) return { ok: false, code: 'not-yours' }

  const amount = typeof row.amount === 'number' ? row.amount : null
  const businessName =
    typeof row.business === 'object' && row.business?.name ? row.business.name : 'Vardenia'
  const done = (already: boolean): ConfirmOutcome => ({
    ok: true,
    amount: amount ?? 0,
    businessName,
    already,
    fixedBill: billIsAsBooked(row as Parameters<typeof billIsAsBooked>[0]),
    billChange: billChangeOf(row as Parameters<typeof billChangeOf>[0]),
  })

  if (row.status === 'completed' && row.visitConfirmedAt && row.visitConfirmedBy === 'scan') {
    return named.cents === Math.round((amount ?? 0) * 100)
      ? done(true)
      : { ok: false, code: 'stale' }
  }

  const stage = visitStage(
    {
      status: row.status,
      end: new Date(row.end),
      amount,
      visitConfirmedAt: row.visitConfirmedAt ? new Date(row.visitConfirmedAt) : null,
    },
    now,
  )
  if (stage !== 'awaiting-scan') return { ok: false, code: 'not-awaiting' }

  const entered = row.amountEnteredAt ? new Date(row.amountEnteredAt).getTime() : NaN
  if (named.cents !== Math.round((amount ?? 0) * 100) || named.enteredAt !== entered) {
    return { ok: false, code: 'stale' }
  }

  const iso = now.toISOString()
  const written = await payload.update({
    collection: 'bookings',
    where: {
      and: [
        { id: { equals: row.id } },
        { status: { equals: 'confirmed' } },
        { visitConfirmedAt: { exists: false } },
      ],
    },
    data: {
      status: 'completed',
      visitConfirmedAt: iso,
      visitConfirmedBy: 'scan',
      guestAnswer: 'came',
      guestAnsweredAt: iso,
    } as never,
    depth: 0,
    overrideAccess: true,
    context: { visitConfirmed: true },
  })
  // Payload does not throw for a per-document refusal (a guard or validation):
  // it returns no docs and lists the errors. That is a failure, not "already".
  if (written.errors?.length) {
    // The usual cause is the other half of a simultaneous pair (see above):
    // look again before calling it a failure.
    const settled = await load()
    if (settled && settled !== 'error' && settled.status === 'completed') {
      const mine =
        (typeof settled.customer === 'object' ? settled.customer?.id : settled.customer) ===
        customerId
      if (mine && settled.visitConfirmedBy === 'scan') return done(true)
      if (mine) return { ok: false, code: 'not-awaiting' }
    }
    await reportError(new Error(written.errors.map((e) => e.message).join('; ')), {
      source: 'visit.confirm-write',
      extra: { booking: row.id },
    })
    return { ok: false, code: 'error' }
  }
  if (written.docs.length === 0) {
    // Nothing matched and nothing failed: someone else's scan got there first.
    // Say "already" only if the booking now shows a scan by this customer.
    const now2 = await load()
    if (
      now2 &&
      now2 !== 'error' &&
      now2.status === 'completed' &&
      now2.visitConfirmedBy === 'scan' &&
      (typeof now2.customer === 'object' ? now2.customer?.id : now2.customer) === customerId
    ) {
      return done(true)
    }
    return { ok: false, code: 'error' }
  }

  // sendVisitEmail never throws; the guard is for a mock or a future change.
  await sendVisitEmail(payload, row.id, 'recorded').catch((error) =>
    reportError(error, { source: 'visit.confirm-email', extra: { booking: row.id } }),
  )
  return done(false)
}

// ---------------------------------------------------------------------------
// Auto-complete: the guest never scanned
// ---------------------------------------------------------------------------

/** Visits completed in one run; the rest wait for the next, 15 minutes on. */
export const AUTO_COMPLETE_BATCH = 20

export interface AutoCompleteResult {
  completed: number
  failed: number
}

const HOUR_MS = 3_600_000

/** No new booking is started after this long into one run. */
export const AUTO_COMPLETE_BUDGET_MS = 7_000

/**
 * Completes the visits whose guest did not scan, 24 hours after the bill was
 * entered, at the owner's amount (visit-confirmation, 8 December 2026).
 *
 * Run every 15 minutes by netlify/functions/auto-complete-visits.mts through
 * POST /booking/visit/auto-complete.
 *
 * Only a booking that is `confirmed`, has an amount above zero, has had its bill
 * for 24 hours, was never confirmed and was never reported. The guard does not
 * check the amount on this path (it trusts `context.autoCompleted`), so this is
 * the one place that does. The write repeats every condition, so a bill changed,
 * a report or a scan between the read and the write matches nothing. No
 * `guestAnswer` is written: the guest did not say they came.
 *
 * Two runs at once, or a scan landing during a run: the second writer blocks on
 * the booking's status row lock and is then refused with a 409 inside
 * `written.errors` (see confirmVisit). A booking found completed after such a
 * refusal is skipped silently: it was done, just not by this write, and the
 * one that did it sends the email. Never a second completion, never a second
 * email.
 *
 * A time budget keeps one run inside the function's limit: no new row is
 * started after AUTO_COMPLETE_BUDGET_MS, and the next 15-minute run continues.
 */
export async function autoCompleteVisits(
  payload: Payload,
  now: Date = new Date(),
  clock: () => number = Date.now,
): Promise<AutoCompleteResult> {
  const started = clock()
  const cutoff = new Date(now.getTime() - CONFIRM_WITHIN_HOURS * HOUR_MS).toISOString()
  const due = await payload.find({
    collection: 'bookings',
    where: {
      and: [
        { status: { equals: 'confirmed' } },
        { amount: { greater_than: 0 } },
        { amountEnteredAt: { less_than_equal: cutoff } },
        { visitConfirmedAt: { exists: false } },
        { problemReportedAt: { exists: false } },
      ],
    },
    sort: 'amountEnteredAt',
    limit: AUTO_COMPLETE_BATCH,
    depth: 0,
    overrideAccess: true,
  })

  const result: AutoCompleteResult = { completed: 0, failed: 0 }
  for (const booking of due.docs as unknown as Row[]) {
    if (clock() - started >= AUTO_COMPLETE_BUDGET_MS) break
    const facts = {
      status: booking.status,
      amount: booking.amount ?? null,
      amountEnteredAt: booking.amountEnteredAt ? new Date(booking.amountEnteredAt) : null,
      visitConfirmedAt: booking.visitConfirmedAt ? new Date(booking.visitConfirmedAt) : null,
    }
    if (!shouldAutoComplete(facts, now)) continue

    try {
      const written = await payload.update({
        collection: 'bookings',
        where: {
          and: [
            { id: { equals: booking.id } },
            { status: { equals: 'confirmed' } },
            { amount: { greater_than: 0 } },
            { amountEnteredAt: { less_than_equal: cutoff } },
            { visitConfirmedAt: { exists: false } },
            { problemReportedAt: { exists: false } },
          ],
        },
        data: {
          status: 'completed',
          visitConfirmedAt: now.toISOString(),
          visitConfirmedBy: 'auto',
        } as never,
        depth: 0,
        overrideAccess: true,
        context: { autoCompleted: true },
      })
      // A per-document refusal is returned, not thrown (see confirmVisit).
      if (written.errors?.length) {
        if (await isCompleted(payload, booking.id)) continue // done by someone else meanwhile
        result.failed += 1
        await reportError(new Error(written.errors.map((e) => e.message).join('; ')), {
          source: 'visit.auto-complete-write',
          extra: { booking: booking.id },
        })
        continue
      }
      if (written.docs.length === 0) continue // answered or changed meanwhile
      result.completed += 1
    } catch (error) {
      result.failed += 1
      await reportError(error, {
        source: 'visit.auto-complete-write',
        extra: { booking: booking.id },
      })
      continue
    }

    await sendVisitEmail(payload, booking.id, 'auto').catch((error) =>
      reportError(error, { source: 'visit.auto-complete-email', extra: { booking: booking.id } }),
    )
  }
  return result
}

/** Whether the booking now reads `completed`; false when it cannot be read. */
async function isCompleted(payload: Payload, id: number): Promise<boolean> {
  try {
    const row = (await payload.findByID({
      collection: 'bookings',
      id,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Row | null
    return row?.status === 'completed'
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// The problem report
// ---------------------------------------------------------------------------

export type ReportOutcome = 'recorded' | 'already' | 'closed' | 'not-found' | 'invalid'

/**
 * What a report token names: the emailed attendance token proves itself (no
 * sign-in); the scan screen's visit token is only a QR code anyone could have
 * photographed, so it counts only with the booking's own signed-in customer.
 */
function reportTarget(token: string, customerId: number | undefined) {
  const emailed = bookingIdFromToken(token)
  if (emailed !== null) return { id: emailed, mustOwn: false }
  const scanned = readVisitToken(token)
  if (scanned && customerId !== undefined) return { id: scanned.id, mustOwn: true }
  return null
}

async function loadForReport(payload: Payload, id: number): Promise<Row | null> {
  try {
    return (await payload.findByID({
      collection: 'bookings',
      id,
      depth: 1,
      overrideAccess: true,
    })) as unknown as Row | null
  } catch (error) {
    const e = error as { status?: number; name?: string }
    if (e?.status === 404 || e?.name === 'NotFound') return null
    throw error
  }
}

const ownerOf = (row: Row) => (typeof row.customer === 'object' ? row.customer?.id : row.customer)

/**
 * The guest reports a problem with a recorded visit, within 24 hours of its
 * confirmation (whether by scan or automatically). Freezes billing until staff
 * decide (the statement leaves reported visits out), and tells the team.
 *
 * Written only where nothing was reported yet, so a double press reports once.
 * Throws if the write is refused or fails; the route turns that into a 500.
 */
export async function reportProblem({
  payload,
  token,
  customerId,
  reason,
  amount,
  now,
}: {
  payload: Payload
  token: string
  customerId?: number
  /** Why: "did-not-come" or "amount-differs" (core PROBLEM_REASONS). */
  reason?: unknown
  /** What the guest says they paid; only for "amount-differs". */
  amount?: unknown
  now: Date
}): Promise<ReportOutcome> {
  const target = reportTarget(token, customerId)
  if (!target) return 'not-found'
  const row = await loadForReport(payload, target.id)
  if (!row) return 'not-found'
  if (target.mustOwn && ownerOf(row) !== customerId) return 'not-found'

  if (row.problemReportedAt) return 'already'
  const facts = {
    status: row.status,
    visitConfirmedAt: row.visitConfirmedAt ? new Date(row.visitConfirmedAt) : null,
    problemReportedAt: null,
  }
  if (!canReportProblem(facts, now)) return 'closed'

  // The reason, and for "the amount differs" what the guest says they paid. The
  // bill of a nightlife package charged at its booked price has no amount to
  // dispute; one the venue changed does. "Did not come" always applies.
  if (!isProblemReason(reason)) return 'invalid'
  let problemAmount: number | null = null
  if (reason === 'amount-differs') {
    const typed = typeof amount === 'number' ? amount : Number.NaN
    problemAmount = Math.round(typed * 100) / 100
    const venue = typeof row.amount === 'number' ? row.amount : null
    if (
      !Number.isFinite(problemAmount) ||
      problemAmount <= 0 ||
      problemAmount > 1_000_000 ||
      problemAmount === venue ||
      billIsAsBooked(row as Parameters<typeof billIsAsBooked>[0])
    ) {
      return 'invalid'
    }
  }

  const written = await payload.update({
    collection: 'bookings',
    where: {
      and: [
        { id: { equals: row.id } },
        { status: { equals: 'completed' } },
        { visitConfirmedAt: { exists: true } },
        { problemReportedAt: { exists: false } },
      ],
    },
    data: {
      problemReportedAt: now.toISOString(),
      problemReason: reason,
      problemAmount,
    } as never,
    depth: 0,
    overrideAccess: true,
  })
  if (written.errors?.length) {
    const error = new Error(written.errors.map((e) => e.message).join('; '))
    await reportError(error, { source: 'visit.report-write', extra: { booking: row.id } })
    throw error
  }
  if (written.docs.length === 0) return 'already'

  await alertTeam(payload, row.id, 'guest-reported')
  return 'recorded'
}

export interface ReportSummary {
  place: string
  start: Date
  amount: number | null
  /** The report can still be made. */
  open: boolean
  /** One was already made. */
  reported: boolean
  /** The bill is the price it was booked at (a nightlife package): no amount to dispute. */
  fixedBill: boolean
  billChange: BillChange | null
}

/** What the report page shows for an emailed token; null when it is not ours. */
export async function reportSummary(
  payload: Payload,
  token: string,
  now: Date = new Date(),
): Promise<ReportSummary | null> {
  const id = bookingIdFromToken(token)
  if (id === null) return null
  const row = (await loadForReport(payload, id).catch(() => null)) as
    (Row & { start?: string; problemReportedAt?: string | null }) | null
  if (!row) return null
  const place =
    typeof row.business === 'object' && row.business?.name ? row.business.name : 'Vardenia'
  const confirmed = row.visitConfirmedAt ? new Date(row.visitConfirmedAt) : null
  return {
    place,
    start: new Date(row.start ?? row.end),
    amount: typeof row.amount === 'number' ? row.amount : null,
    open: canReportProblem(
      { status: row.status, visitConfirmedAt: confirmed, problemReportedAt: null },
      now,
    ),
    reported: Boolean(row.problemReportedAt),
    fixedBill: billIsAsBooked(row as Parameters<typeof billIsAsBooked>[0]),
    billChange: billChangeOf(row as Parameters<typeof billChangeOf>[0]),
  }
}
