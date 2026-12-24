import { staffSummary } from './staff-selection'
import type { Payload, TypedUser } from 'payload'
import { LISTING_TIERS, can, tierOf } from '@vardenia/core'
import { TIER_LABELS } from '../fields/tier'
import { beirutDate, beirutInstant } from './beirut'
import { dashboardCounts } from './dashboard-stats'
import { emailWarning } from './email'
import { indexingNotice } from './indexing'
import { turnstileWarning } from './turnstile'
import {
  DEADLINE_SOON_DAYS,
  deadlineFilters,
  listHref,
  loadQueueCounts,
  queueHref,
} from './submission-queues'

/**
 * What the admin home page shows: a handful of numbers, and a to-do list
 * grouped by area.
 *
 * Everything on the list is there because somebody has to act on it, and each
 * item says what to do, not only what is wrong. An area with nothing in it does
 * not appear, so an empty list means there is genuinely nothing to do.
 *
 * Queries run with `overrideAccess: false` and the signed-in user, so the same
 * field rules apply here as anywhere else. Contract dates reach this page
 * because the reader is staff, not because the home page is special.
 */

const DAY = 86_400_000

/** Contracts inside this window are worth chasing now. */
const EXPIRING_SOON_DAYS = 30

/** How far back the scan figure looks. */
export const SCAN_WINDOW_DAYS = 30

/** A booking request unanswered this long is a guest left waiting. */
export const UNANSWERED_HOURS = 24

/** How many waiting requests are listed one by one before "and N more". */
const WAITING_SHOWN = 5

const HOUR = 3_600_000

/** "20 Aug 2026, 20:00" in Beirut, which is where every booking happens. */
function beirutMoment(value: string | undefined): string {
  if (!value) return 'an unknown date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'an unknown date'
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Beirut',
  })
}

/**
 * What an unanswered request asks of the team, and how urgently.
 *
 * Urgent when the booking is within two days or already past: a guest who
 * booked for tonight needs an answer now, and one whose evening has gone needs
 * the request closed rather than left open for ever.
 */
export function waitingRequest(
  createdAt: string | undefined,
  start: string | undefined,
  now: Date,
): { detail: string; tone: 'warn' | 'error' } {
  const asked = createdAt ? new Date(createdAt).getTime() : NaN
  const hours = Number.isFinite(asked) ? Math.floor((now.getTime() - asked) / HOUR) : null
  const waited =
    hours === null
      ? 'Waiting'
      : hours < 48
        ? `Waiting ${hours} hours`
        : `Waiting ${Math.floor(hours / 24)} days`
  const begins = start ? new Date(start).getTime() : NaN

  if (Number.isFinite(begins) && begins <= now.getTime()) {
    return {
      detail: `${waited}, for ${beirutMoment(start)}, which has passed. Decline it, or confirm it only if the venue took the guest.`,
      tone: 'error',
    }
  }
  const soon = Number.isFinite(begins) && begins - now.getTime() < 48 * HOUR
  return {
    detail: `${waited}, for ${beirutMoment(start)}. Phone the venue, then confirm or decline it from the booking.`,
    tone: soon ? 'error' : 'warn',
  }
}

/**
 * An Event Staff request still New after a day (D4): how long the guest has
 * waited, and urgent when the event is within a week or already past.
 */
export function waitingStaffRequest(
  createdAt: string | undefined,
  eventDate: string | null | undefined,
  now: Date,
): { detail: string; tone: 'warn' | 'error' } {
  const asked = createdAt ? new Date(createdAt).getTime() : NaN
  const hours = Number.isFinite(asked) ? Math.floor((now.getTime() - asked) / HOUR) : null
  const waited =
    hours === null
      ? 'Waiting'
      : hours < 48
        ? `Waiting ${hours} hours`
        : `Waiting ${Math.floor(hours / 24)} days`
  const today = beirutDate(now)
  const event = typeof eventDate === 'string' ? eventDate : ''
  if (event && event < today) {
    return {
      detail: `${waited}, for an event on ${event}, which has passed. Set it to Declined.`,
      tone: 'error',
    }
  }
  const days = event ? Math.round((Date.parse(event) - Date.parse(today)) / DAY) : null
  return {
    detail: `${waited}${event ? `, for an event on ${event}` : ''}. Call or email the guest, then set the status to Contacted.`,
    tone: days !== null && days <= 7 ? 'error' : 'warn',
  }
}

/** A statement unpaid this long after it was sent: the booking button may go off. */
const SWITCH_OFF_DAYS = 30

/** The tiers that get a QR code, so a missing one is a fault rather than the design. */
const TIERS_WITH_CODES = LISTING_TIERS.filter((tier) => can(tier, 'qrCode'))

export type AttentionArea = 'Site setup' | 'Bookings' | 'Billing' | 'Listings' | 'Reviews'

export interface AttentionItem {
  area: AttentionArea
  title: string
  /** What is wrong and what to do about it, in one sentence. */
  detail: string
  /**
   * Optional, because not everything needing attention is a document. A
   * configuration problem is fixed in the hosting dashboard, and inventing a
   * destination would be worse than not linking.
   */
  href?: string
  /** `info` is a note, not a task: grey, and not counted in the to-do total. */
  tone: 'info' | 'warn' | 'error'
}

export interface PlaceCounter {
  key: string
  label: string
  value: number
  href: string
  /** Shown in warning colours when above zero: the team has to act. */
  urgent: boolean
}

export interface AdminHome {
  numbers: {
    listingsLive: number
    listingDrafts: number
    bookingsThisMonth: number
    scans: number
    feesOwed: number
    /** Magazine Places forms whose downpayment was received (or waived): to review. */
    submissionsToReview: number
    /** Forms started and not finished (the number is held for a short while). */
    incompleteForms: number
  }
  /**
   * The Magazine Places counters (PRD A15), each with the filtered list it
   * opens. Null when the counts could not be read; the page still renders.
   */
  places: PlaceCounter[] | null
  attention: AttentionItem[]
}

/** Dates only. A contract does not end at a time of day. */
export function formatDate(value?: string | Date | null): string {
  if (!value) return 'an unknown date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'an unknown date'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * What an overdue statement asks of the team, which changes once it has been
 * unpaid for thirty days since it was sent.
 */
export function overdueDetail(dueAt: string | undefined, sentAt: string | undefined, now: Date) {
  const unpaidSince = `Unpaid since ${formatDate(dueAt)}.`
  const sent = sentAt ? new Date(sentAt).getTime() : NaN
  if (!Number.isFinite(sent)) return `${unpaidSince} Contact the venue.`
  const switchOff = new Date(sent + SWITCH_OFF_DAYS * DAY)
  return switchOff.getTime() <= now.getTime()
    ? `${unpaidSince} More than ${SWITCH_OFF_DAYS} days since it was sent: the venue's booking button can be switched off.`
    : `${unpaidSince} Contact the venue. The booking button can be switched off from ${formatDate(switchOff)}.`
}

/**
 * The six Magazine Places counters of PRD A15, each linking to the same
 * filtered list its number counts (lib/submission-queues).
 */
export function placeCounters(
  counts: Record<string, number> | null | undefined,
  now: Date,
): PlaceCounter[] | null {
  if (!counts) return null
  const due = deadlineFilters(now)['due-within']
  return [
    {
      key: 'awaiting-downpayment',
      label: 'Awaiting downpayment',
      value: counts['awaiting-downpayment'] ?? 0,
      href: queueHref('awaiting-downpayment'),
      urgent: false,
    },
    {
      key: 'to-review',
      label: 'To review',
      value: counts['to-review'] ?? 0,
      href: queueHref('to-review'),
      urgent: true,
    },
    {
      key: 'awaiting-rest',
      label: 'Awaiting the rest',
      value: counts['awaiting-rest'] ?? 0,
      href: queueHref('awaiting-rest'),
      urgent: false,
    },
    {
      key: 'ready-to-publish',
      label: 'Ready to publish',
      value: counts['ready-to-publish'] ?? 0,
      href: queueHref('ready-to-publish'),
      urgent: true,
    },
    {
      key: 'refunds',
      label: 'Refunds to send',
      value: counts.refunds ?? 0,
      href: queueHref('refunds'),
      urgent: true,
    },
    {
      key: 'due-within',
      label: `Deadlines within ${DEADLINE_SOON_DAYS} days`,
      value: counts['due-within'] ?? 0,
      href: listHref(due.where, due.sort),
      urgent: true,
    },
  ]
}

export async function adminHome(
  payload: Payload,
  user: TypedUser,
  now = new Date(),
): Promise<AdminHome> {
  const soon = new Date(now.getTime() + EXPIRING_SOON_DAYS * DAY)
  const windowStart = new Date(now.getTime() - SCAN_WINDOW_DAYS * DAY)
  const today = beirutDate(now)
  const monthStart = beirutInstant(`${today.slice(0, 8)}01`, '00:00') ?? now

  const opts = { depth: 0, limit: 5, overrideAccess: false, user } as const

  const [
    counts,
    bookings,
    owed,
    expired,
    expiring,
    codeless,
    disputed,
    overdue,
    drafts,
    reviews,
    waiting,
    visitDisputes,
    placeCounts,
    staffWaiting,
  ] = await Promise.all([
    dashboardCounts(payload, windowStart),
    payload.count({
      collection: 'bookings',
      where: {
        and: [
          { start: { greater_than_equal: monthStart.toISOString() } },
          { status: { in: ['pending', 'confirmed', 'completed'] } },
        ],
      },
      overrideAccess: false,
      user,
    }),
    payload.find({
      ...opts,
      limit: 500,
      collection: 'statements',
      where: { status: { equals: 'sent' } },
      select: { total: true },
    }),

    // Lapsed, and still on its tier. Nothing expires on its own (see
    // packages/core/src/tiers.ts), so this is the only thing that notices.
    payload.find({
      ...opts,
      collection: 'businesses',
      where: {
        and: [
          { contractEndsAt: { less_than: now.toISOString() } },
          { isSample: { not_equals: true } },
        ],
      },
      sort: 'contractEndsAt',
    }),
    payload.find({
      ...opts,
      collection: 'businesses',
      where: {
        and: [
          { contractEndsAt: { greater_than_equal: now.toISOString() } },
          { contractEndsAt: { less_than: soon.toISOString() } },
          { isSample: { not_equals: true } },
        ],
      },
      sort: 'contractEndsAt',
    }),

    // A published listing with no code cannot go in the magazine. The hook
    // mints one, so anything here means it failed. Only on a tier that gets a
    // code: a basic listing has none by design.
    payload.find({
      ...opts,
      collection: 'businesses',
      where: {
        and: [
          { qrCode: { exists: false } },
          { _status: { equals: 'published' } },
          { tier: { in: TIERS_WITH_CODES } },
        ],
      },
    }),

    payload.find({
      ...opts,
      collection: 'statements',
      where: {
        and: [{ status: { equals: 'sent' } }, { 'lines.disputeOutcome': { equals: 'open' } }],
      },
    }),
    payload.find({
      ...opts,
      collection: 'statements',
      where: {
        and: [{ status: { equals: 'sent' } }, { dueAt: { less_than: now.toISOString() } }],
      },
      sort: 'dueAt',
    }),
    payload.count({
      collection: 'statements',
      where: { status: { equals: 'draft' } },
      overrideAccess: false,
      user,
    }),
    payload.count({
      collection: 'reviews',
      where: { status: { equals: 'pending' } },
      overrideAccess: false,
      user,
    }),

    // Requests still pending a day after they were made, oldest first. The
    // venue's name comes with them, because the answer is a phone call to it.
    payload.find({
      ...opts,
      limit: WAITING_SHOWN,
      depth: 1,
      collection: 'bookings',
      where: {
        and: [
          { status: { equals: 'pending' } },
          {
            createdAt: {
              less_than: new Date(now.getTime() - UNANSWERED_HOURS * HOUR).toISOString(),
            },
          },
        ],
      },
      sort: 'createdAt',
      select: { reference: true, createdAt: true, start: true, business: true },
      populate: { businesses: { name: true } },
    }),

    // Visits where the guest and the venue disagree and nobody has decided
    // (core/attendance). Each is money: a real visit marked a no-show is a
    // fee the venue is not paying.
    payload.find({
      ...opts,
      limit: WAITING_SHOWN,
      depth: 1,
      collection: 'bookings',
      where: { attendanceDisputed: { equals: true } },
      sort: 'end',
      select: { reference: true, status: true, guestAnswer: true, business: true },
      populate: { businesses: { name: true } },
    }),

    // Magazine Places counters (PRD A15): every chip of the Listings list in
    // one SQL statement, staff only (lib/submission-queues). A failure leaves
    // the counters out rather than the whole page.
    loadQueueCounts(payload, user, now).catch((error: unknown) => {
      payload.logger.error({ err: error, msg: 'Admin home: Magazine Places counts failed' })
      return null
    }),

    // Event Staff requests still New a day after they were sent (10 December
    // 2026, docs/EVENT-STAFF-PRD.md D4), oldest first. The team answers these
    // itself, so nobody else will.
    payload.find({
      ...opts,
      limit: WAITING_SHOWN,
      collection: 'staff-requests',
      where: {
        and: [
          { status: { equals: 'new' } },
          {
            createdAt: {
              less_than: new Date(now.getTime() - UNANSWERED_HOURS * HOUR).toISOString(),
            },
          },
        ],
      },
      sort: 'createdAt',
      select: { reference: true, createdAt: true, role: true, eventDate: true, name: true },
    }),
  ])

  const attention: AttentionItem[] = []

  // Site setup first: each affects the whole site rather than one listing, and
  // each fails silently everywhere else.
  const indexing = indexingNotice()
  if (indexing) attention.push({ area: 'Site setup', ...indexing })
  const email = emailWarning()
  if (email) {
    attention.push({
      area: 'Site setup',
      title: 'Email is not delivering',
      detail: email,
      tone: email.includes('redirected') ? 'error' : 'warn',
    })
  }
  // The anti-bot check: off, or unable to work (21 November 2026). lib/turnstile.
  const antiBot = turnstileWarning()
  if (antiBot) attention.push({ area: 'Site setup', ...antiBot })

  // Guests waiting for an answer come before money: they are people, now.
  for (const doc of waiting.docs as {
    id: number
    reference?: string | null
    createdAt?: string
    start?: string
    business?: { name?: string | null } | number | null
  }[]) {
    const venue =
      typeof doc.business === 'object' && doc.business?.name ? doc.business.name : 'The venue'
    attention.push({
      area: 'Bookings',
      title: `${doc.reference ?? `Booking ${doc.id}`}: ${venue} has not answered`,
      ...waitingRequest(doc.createdAt, doc.start, now),
      href: `/admin/collections/bookings/${doc.id}`,
    })
  }
  if (waiting.totalDocs > waiting.docs.length) {
    const more = waiting.totalDocs - waiting.docs.length
    attention.push({
      area: 'Bookings',
      title: `${more} more request${more === 1 ? '' : 's'} waiting over ${UNANSWERED_HOURS} hours`,
      detail: 'The oldest are listed above. The full list is under Bookings.',
      href: '/admin/collections/bookings?where[status][equals]=pending',
      tone: 'warn',
    })
  }

  for (const doc of staffWaiting.docs as {
    id: number
    reference?: string | null
    createdAt?: string
    role?: string | null
    eventDate?: string | null
    name?: string | null
  }[]) {
    attention.push({
      area: 'Bookings',
      title: `Event Staff ${doc.reference ?? doc.id}: ${staffSummary(doc, 'hostesses', 'waiters')} for ${doc.name ?? 'a guest'}, not answered`,
      ...waitingStaffRequest(doc.createdAt, doc.eventDate, now),
      href: `/admin/collections/staff-requests/${doc.id}`,
    })
  }
  if (staffWaiting.totalDocs > staffWaiting.docs.length) {
    const more = staffWaiting.totalDocs - staffWaiting.docs.length
    attention.push({
      area: 'Bookings',
      title: `${more} more staff request${more === 1 ? '' : 's'} waiting over ${UNANSWERED_HOURS} hours`,
      detail: 'The oldest are listed above. The full list is under Bookings > Staff requests.',
      href: '/admin/collections/staff-requests?where[status][equals]=new',
      tone: 'warn',
    })
  }

  for (const doc of visitDisputes.docs as {
    id: number
    reference?: string | null
    status?: string
    guestAnswer?: string | null
    business?: { name?: string | null } | number | null
  }[]) {
    const venue =
      typeof doc.business === 'object' && doc.business?.name ? doc.business.name : 'the venue'
    attention.push({
      area: 'Bookings',
      title: `${doc.reference ?? `Booking ${doc.id}`}: disputed visit at ${venue}`,
      detail:
        doc.guestAnswer === 'came'
          ? `The guest says they came; the venue marked it ${doc.status === 'cancelled' ? 'cancelled' : 'a no-show'}. Check with the venue, then set Team decision on the booking.`
          : 'The guest says they did not come; the venue marked it completed. Check with the venue, then set Team decision on the booking.',
      href: `/admin/collections/bookings/${doc.id}`,
      tone: 'error',
    })
  }
  if (visitDisputes.totalDocs > visitDisputes.docs.length) {
    const more = visitDisputes.totalDocs - visitDisputes.docs.length
    attention.push({
      area: 'Bookings',
      title: `${more} more disputed visit${more === 1 ? '' : 's'}`,
      detail: 'The oldest are listed above. All of them are under Bookings, filtered to disputed.',
      href: '/admin/collections/bookings?where[attendanceDisputed][equals]=true',
      tone: 'error',
    })
  }

  for (const doc of disputed.docs as { id: number; number?: string | null }[]) {
    attention.push({
      area: 'Billing',
      title: `${doc.number ?? `Bill ${doc.id}`}: a line was questioned`,
      detail: 'Check with the guest, then set the line to upheld (removed) or rejected (kept).',
      href: `/admin/collections/statements/${doc.id}`,
      tone: 'warn',
    })
  }
  for (const doc of overdue.docs as {
    id: number
    number?: string | null
    dueAt?: string
    sentAt?: string
  }[]) {
    attention.push({
      area: 'Billing',
      title: `${doc.number ?? `Bill ${doc.id}`}: overdue`,
      detail: overdueDetail(doc.dueAt, doc.sentAt, now),
      href: `/admin/collections/statements/${doc.id}`,
      tone: 'error',
    })
  }
  if (drafts.totalDocs > 0) {
    attention.push({
      area: 'Billing',
      title: `${drafts.totalDocs} draft bill${drafts.totalDocs === 1 ? '' : 's'} not sent`,
      detail: 'Check them, then send them from Monthly billing. Venues see nothing until then.',
      href: '/admin/billing',
      tone: 'warn',
    })
  }

  for (const doc of expired.docs as {
    id: number
    name?: string | null
    contractEndsAt?: string
    tier?: unknown
  }[]) {
    attention.push({
      area: 'Listings',
      title: `${doc.name ?? `Listing ${doc.id}`}: contract ended`,
      detail: `Ended ${formatDate(doc.contractEndsAt)}, still on ${TIER_LABELS[tierOf(doc.tier)]}. Renew it, or change the tier.`,
      href: `/admin/collections/businesses/${doc.id}`,
      tone: 'error',
    })
  }
  for (const doc of expiring.docs as {
    id: number
    name?: string | null
    contractEndsAt?: string
  }[]) {
    attention.push({
      area: 'Listings',
      title: `${doc.name ?? `Listing ${doc.id}`}: contract ending`,
      detail: `Ends ${formatDate(doc.contractEndsAt)}. Time to talk about renewing.`,
      href: `/admin/collections/businesses/${doc.id}`,
      tone: 'warn',
    })
  }
  for (const doc of codeless.docs as { id: number; name?: string | null }[]) {
    attention.push({
      area: 'Listings',
      title: `${doc.name ?? `Listing ${doc.id}`}: no QR code`,
      detail:
        'Published on Silver with no QR code, so it cannot go to print. Save the listing once to create one.',
      href: `/admin/collections/businesses/${doc.id}`,
      tone: 'error',
    })
  }

  if (reviews.totalDocs > 0) {
    attention.push({
      area: 'Reviews',
      title: `${reviews.totalDocs} review${reviews.totalDocs === 1 ? '' : 's'} waiting for approval`,
      detail: 'Guests cannot see a review until it is approved.',
      href: '/admin/collections/reviews?where[status][equals]=pending',
      tone: 'warn',
    })
  }

  const toReview = placeCounts?.['to-review'] ?? 0
  if (toReview > 0) {
    attention.push({
      area: 'Listings',
      title: `${toReview} submission${toReview === 1 ? '' : 's'} to review`,
      detail:
        'Magazine Places forms whose downpayment was received (or waived). Open each one to accept or reject it.',
      href: queueHref('to-review'),
      tone: 'warn',
    })
  }
  const refunds = placeCounts?.refunds ?? 0
  if (refunds > 0) {
    attention.push({
      area: 'Listings',
      title: `${refunds} refund${refunds === 1 ? '' : 's'} to send`,
      detail:
        'Not accepted after paying. Send the money back by Whish to the number it came from, then press Refund sent on the listing.',
      href: queueHref('refunds'),
      tone: 'error',
    })
  }
  const deadlinesPassed = placeCounts?.overdue ?? 0
  if (deadlinesPassed > 0) {
    attention.push({
      area: 'Listings',
      title: `${deadlinesPassed} payment deadline${deadlinesPassed === 1 ? '' : 's'} passed and not closed`,
      detail:
        'The payment job closes these every hour. If they stay longer, check that the scheduled job is running.',
      href: listHref(deadlineFilters(now).overdue.where, deadlineFilters(now).overdue.sort),
      tone: 'error',
    })
  }

  const feesOwed = (owed.docs as { total?: number | null }[]).reduce(
    (sum, doc) => sum + Number(doc.total ?? 0),
    0,
  )

  return {
    numbers: {
      listingsLive: counts.publishedListings,
      listingDrafts: counts.draftListings,
      bookingsThisMonth: bookings.totalDocs,
      scans: counts.recentScans,
      feesOwed,
      submissionsToReview: toReview,
      incompleteForms: placeCounts?.incomplete ?? 0,
    },
    places: placeCounters(placeCounts, now),
    attention,
  }
}
