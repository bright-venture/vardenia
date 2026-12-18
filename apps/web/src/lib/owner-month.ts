import { headers as nextHeaders } from 'next/headers'
import { getPayload, type Payload, type Where } from 'payload'
import {
  commissionFor,
  countsAsCompleted,
  effectiveRate,
  periodBounds,
  type AttendanceVerdict,
  type ProblemReason,
  type BaseSource,
  type BillableBooking,
  type BookingStatus,
  type GuestAnswer,
} from '@vardenia/core'
import config from '../payload.config'
import { BUSINESS_USER_COLLECTION } from '../access/index'
import { beirutDate, beirutInstant } from './beirut'
import { statementGuestNames } from './statement-guests'

/**
 * A partner's "this month so far" (15 December 2026): the visits already
 * completed this month and the commission on each, so a statement drawn up
 * after the 8th of the next month holds no surprise.
 *
 * Read only, and an estimate: it creates nothing. It uses the same rules as
 * drawing up a statement (core commissionFor, effectiveRate, countsAsCompleted)
 * and the same month rule (the Beirut month a booking ENDS in), so the figures
 * match what the statement later computes unless an amount is corrected or a
 * visit is questioned in between.
 */

export interface MonthBooking {
  id: number | string
  reference: string
  start: string
  end: string
  partySize: number
  status: BookingStatus
  amount?: number | null
  guestAmount?: number | null
  guestAnswer?: GuestAnswer | null
  attendanceVerdict?: AttendanceVerdict | null
  problemReportedAt?: string | null
  problemReason?: ProblemReason | null
  problemAmount?: number | null
  /** First name and last initial, "Rania H."; empty when unknown. */
  guest: string
}

export interface MonthLine {
  id: string
  day: string
  reference: string
  guest: string
  base: number
  baseFrom: BaseSource
  rate: number
  amount: number
}

export interface MonthSoFar {
  /** "2026-12", the Beirut month it is now. */
  period: string
  lines: MonthLine[]
  /** Sum of the commissions, in dollars. */
  total: number
  /** Completed visits owed commission but with no amount yet. */
  awaitingAmount: number
}

export interface MonthTerms {
  rate: number | null
  waivedUntil: string | null
}

const cents = (value: number): number => Math.round(value * 100)

/** Pure: the month's lines from already-read bookings. */
export function monthSoFar(
  rows: readonly MonthBooking[],
  terms: MonthTerms | null,
  now: Date,
): MonthSoFar {
  const period = beirutDate(now).slice(0, 7)
  const { first, next } = periodBounds(period)
  const from = beirutInstant(first, '00:00')
  const to = beirutInstant(next, '00:00')
  const result: MonthSoFar = { period, lines: [], total: 0, awaitingAmount: 0 }
  if (!terms || terms.rate === null || terms.rate <= 0 || !from || !to) return result
  const settings = { rate: terms.rate, waivedUntil: terms.waivedUntil }

  let totalCents = 0
  for (const row of rows) {
    const end = new Date(row.end)
    // The month a booking ends in is the month it belongs to.
    if (end < from || end >= to) continue

    const start = new Date(row.start)
    const billable: BillableBooking = {
      start,
      end,
      partySize: row.partySize,
      status: row.status,
      amount: row.amount ?? null,
      guestAmount: row.guestAmount ?? null,
      day: beirutDate(start),
      guestAnswer: row.guestAnswer ?? null,
      verdict: row.attendanceVerdict ?? null,
      problemReportedAt: row.problemReportedAt ? new Date(row.problemReportedAt) : null,
      problemReason: row.problemReason ?? null,
      problemAmount: row.problemAmount ?? null,
    }
    const line = commissionFor(settings, billable, now)
    if (line === 'no-amount') {
      result.awaitingAmount += 1
      continue
    }
    if (!line) continue

    totalCents += cents(line.amount)
    result.lines.push({
      id: String(row.id),
      day: billable.day,
      reference: row.reference,
      guest: row.guest,
      base: line.base,
      baseFrom: line.baseFrom,
      rate: line.rate,
      amount: line.amount,
    })
  }

  result.lines.sort((a, b) =>
    a.day === b.day ? a.reference.localeCompare(b.reference) : a.day < b.day ? -1 : 1,
  )
  result.total = totalCents / 100
  return result
}

/**
 * The bookings a month's list is read from: the same two conditions a statement
 * draws up with (lib/statements `candidates`), so the list and the bill cannot
 * disagree about which visits are in. A visit the venue marked a no-show but
 * staff decided the guest came to is billed, so it is listed.
 */
export function monthBookingsWhere(venueId: number | string, from: Date, to: Date): Where {
  return {
    and: [
      { business: { equals: venueId } },
      { end: { greater_than_equal: from.toISOString() } },
      { end: { less_than: to.toISOString() } },
      {
        or: [
          { status: { in: ['confirmed', 'completed'] } },
          { attendanceVerdict: { equals: 'guest' } },
        ],
      },
    ],
  }
}

/**
 * What the guest said they spent, for the bookings just read.
 *
 * `guestAmount` is a staff-only field, so a read as the owner gives it back
 * empty, and a visit staff decided for the guest (billed on that figure) looked
 * like one with no amount at all. Only this one number is read, only for
 * bookings the owner could already read, and it is used for the commission:
 * the statement shows the venue the same figure as the base of the line.
 */
export async function guestAmountsFor(
  payload: Payload,
  ids: readonly (number | string)[],
): Promise<Map<string, number>> {
  const amounts = new Map<string, number>()
  if (ids.length === 0) return amounts
  const found = await payload.find({
    collection: 'bookings',
    where: { id: { in: [...ids] } },
    depth: 0,
    limit: ids.length,
    pagination: false,
    overrideAccess: true,
    select: { guestAmount: true },
  })
  for (const row of found.docs as unknown as {
    id: number | string
    guestAmount?: number | null
  }[]) {
    if (typeof row.guestAmount === 'number') amounts.set(String(row.id), row.guestAmount)
  }
  return amounts
}

interface BookingDoc {
  id: number | string
  business?: unknown
  reference?: string | null
  start: string
  end: string
  partySize?: number | null
  status: BookingStatus
  amount?: number | null
  guestAmount?: number | null
  guestAnswer?: GuestAnswer | null
  attendanceVerdict?: AttendanceVerdict | null
  problemReportedAt?: string | null
  problemReason?: ProblemReason | null
  problemAmount?: number | null
}

const idOf = (value: unknown): string | null => {
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  return typeof id === 'number' || typeof id === 'string' ? String(id) : null
}

/**
 * This month so far for these listings (the dashboard's chosen place), one
 * entry per listing that has a commission rate. Read as the signed-in owner,
 * so the bookings' own access rule is the boundary. Never throws: a failed
 * read shows nothing rather than breaking the Statements tab.
 */
export async function ownerMonthSoFar(
  places: readonly (string | number)[],
  now: Date = new Date(),
): Promise<MonthSoFar | null> {
  if (places.length === 0) return null
  try {
    const payload = await getPayload({ config })
    const auth = await payload
      .auth({ headers: await nextHeaders() })
      .catch(() => ({ user: null }) as { user: null })
    const user = auth.user
    if (!user || user.collection !== BUSINESS_USER_COLLECTION) return null

    const period = beirutDate(now).slice(0, 7)
    const { first, next } = periodBounds(period)
    const from = beirutInstant(first, '00:00')
    const to = beirutInstant(next, '00:00')
    if (!from || !to) return null

    // The default rate is a single number from Settings; nothing else is read.
    const settings = (await payload
      .findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
      .catch(() => null)) as { defaultRate?: number | null } | null
    const defaultRate = settings?.defaultRate ?? null

    const venues = await payload.find({
      collection: 'businesses',
      where: { id: { in: [...places] } },
      depth: 0,
      limit: places.length,
      pagination: false,
      overrideAccess: false,
      user,
      select: { commission: true },
    })

    const total: MonthSoFar = { period, lines: [], total: 0, awaitingAmount: 0 }
    let totalCents = 0
    let anyRate = false
    for (const venue of venues.docs as unknown as {
      id: number | string
      commission?: { rate?: number | null; waivedUntil?: string | null } | null
    }[]) {
      const rate = effectiveRate(venue.commission?.rate, defaultRate)
      if (rate === null || rate <= 0) continue
      anyRate = true

      const found = await payload.find({
        collection: 'bookings',
        where: monthBookingsWhere(venue.id, from, to),
        depth: 0,
        limit: 500,
        pagination: false,
        sort: 'start',
        overrideAccess: false,
        user,
      })
      const docs = found.docs as unknown as BookingDoc[]
      // An owner cannot read the guests' accounts, so the names come through the
      // same helper the statement uses, for the bookings read just above.
      const ids = docs.map((doc) => doc.id)
      const names = await statementGuestNames(payload, ids).catch(() => new Map<string, string>())
      const guestAmounts = await guestAmountsFor(payload, ids).catch(
        () => new Map<string, number>(),
      )
      const rows: MonthBooking[] = docs.map((doc) => {
        return {
          id: doc.id,
          reference: doc.reference ?? idOf(doc.id) ?? '',
          start: doc.start,
          end: doc.end,
          partySize: Number(doc.partySize ?? 1),
          status: doc.status,
          amount: doc.amount ?? null,
          guestAmount: guestAmounts.get(String(doc.id)) ?? null,
          guestAnswer: doc.guestAnswer ?? null,
          attendanceVerdict: doc.attendanceVerdict ?? null,
          problemReportedAt: doc.problemReportedAt ?? null,
          problemReason: doc.problemReason ?? null,
          problemAmount: doc.problemAmount ?? null,
          guest: names.get(String(doc.id)) ?? '',
        }
      })
      const month = monthSoFar(
        rows,
        { rate, waivedUntil: venue.commission?.waivedUntil?.slice(0, 10) ?? null },
        now,
      )
      total.lines.push(...month.lines)
      total.awaitingAmount += month.awaitingAmount
      totalCents += cents(month.total)
    }
    total.total = totalCents / 100
    // Nothing to say when no listing has a rate: the section stays hidden.
    return anyRate ? total : null
  } catch {
    return null
  }
}
