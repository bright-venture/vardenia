import { PAGE_LAYOUT_LABELS, isPageLayout } from '@vardenia/core'
import type { Payload, PayloadRequest } from 'payload'
import type { Locale } from '@vardenia/i18n'

import { isStaffUser } from '../access/index'
import { ENGINE_HISTORY_KEY, type EngineHistory } from '../hooks/recordSubmissionHistory'
import { siteOrigin } from './auth-email'
import { runInTransaction } from './branches'
import { advisoryLock, placeSubmissionLockKey } from './partner-lock'
import {
  paymentEmail,
  unpaidTeamEmail,
  type EmailLocale,
  type PlaceChangeFact,
} from './place-payment-email'
import { hasLiveDownpayment, summarise, type PaymentEntry } from './place-payment-rules'
import { getPlaceSettings } from './place-settings'
import { findPlaces, issueTitles } from './magazine-places'
import { placeRejectionEmail, teamAlertAddress } from './place-submission-email'
import { isResendEvent, resendEventFor, resendLabel } from './payment-resend'
import { reportError } from './report'
import {
  attachmentName,
  loadReceiptAttachment,
  markReceiptSent,
  type ReceiptAttachment,
} from './place-payment-receipt'

/**
 * The payment emails of the Magazine Places form (spec v4, Task 10).
 *
 * - E1  sent by the owner: pay the downpayment (owner). It REPLACES the first
 *       version's owner confirmation: finish sends only the team alert (E1b).
 * - E1c downpayment reminder (owner, job)
 * - E2  downpayment received, in review (owner)
 * - E3  accepted: pay the rest (owner)
 * - E3paid accepted, and the downpayment already covers the price: nothing
 *       more to pay (owner; shares E3's marker, never resent)
 * - E4  reminder before the deadline for the rest (owner, job)
 * - E5  not accepted: the downpayment is being returned (owner)
 * - E6  did not pay the rest: rejected (owner and team)
 * - E7  lapsed: downpayment not paid in time (owner)
 * - E8  published: congratulations (owner; the partner account's set-password
 *       email is separate and unchanged)
 * - E9  deadline extended: the new date (owner; every time)
 * - E10 the rest received, fully paid: publishing comes next (owner; every time)
 * - E11 refund sent: the downpayment went back (owner; every time)
 * - E12 places changed: what staff changed and the new amount to pay (owner;
 *       every time, unless staff untick it)
 *
 * The wording is lib/place-payment-email. Each email goes out at most once:
 * under the submission's lock (the engine's), the business is read again, the
 * event must still fit its state, and its marker on `submission.payment`
 * (`*EmailSentAt`, `*ReminderSentAt`) must be empty. The email is sent, then
 * the marker stamped in the same transaction, so a failed send leaves it empty
 * and a later try may send it. Asking twice sends once. Staff may resend E1 or
 * E3 on purpose (resendPaymentEmail), which is logged in the history.
 *
 * Callers call this only AFTER their change committed (never inside a
 * transaction that holds the submission's lock: it takes that lock itself),
 * and through `notifyAfterChange`, which never throws: an email can never undo
 * or block a state change.
 */

export type PaymentEvent =
  | 'E1'
  | 'E1c'
  | 'E2'
  | 'E3'
  | 'E3paid'
  | 'E4'
  | 'E5'
  | 'E6'
  | 'E7'
  | 'E8'
  | 'E9'
  | 'E10'
  | 'E11'
  | 'E12'

export const PAYMENT_EVENTS: readonly PaymentEvent[] = [
  'E1',
  'E1c',
  'E2',
  'E3',
  'E3paid',
  'E4',
  'E5',
  'E6',
  'E7',
  'E8',
  'E9',
  'E10',
  'E11',
  'E12',
]

/**
 * The field on `submission.payment` that says when each email went out. E9
 * (deadline extended, 29 November 2026) has none: it goes out every time
 * staff extend a deadline, since each extension gives the owner a new date.
 */
export const EMAIL_MARKERS: Record<PaymentEvent, string | null> = {
  E1: 'submittedEmailSentAt',
  E1c: 'downpaymentReminderSentAt',
  E2: 'downpaymentEmailSentAt',
  E3: 'acceptedEmailSentAt',
  E3paid: 'acceptedEmailSentAt',
  E4: 'balanceReminderSentAt',
  E5: 'notAcceptedEmailSentAt',
  E6: 'unpaidEmailSentAt',
  E7: 'lapsedEmailSentAt',
  E8: 'publishedEmailSentAt',
  E9: null,
  // Fully paid (29 November 2026): sent when the rest is recorded. No marker
  // either: a payment undone and recorded again tells the owner again.
  E10: null,
  // Refund sent (1 December 2026): every time staff record one, like E10.
  E11: null,
  // Places changed (2 December 2026): every save tells the owner the new amount.
  E12: null,
}

export interface PaymentNotifyContext {
  payload: Payload
  businessId: number
  /** Language the owner used, when known (the form's locale). */
  locale?: Locale
  /**
   * The page number the business held before this change. Rejecting and
   * lapsing release it in the same write, so the email would otherwise have
   * none to show.
   */
  listingNumber?: number | null
  now?: Date
  /** E12: what staff changed (removed, added, moved), for the email's list. */
  placeChanges?: PlaceChangeFact[]
  /** E1: the "add your photos later" link (lib/place-photo-later), when one was opened. */
  photoLink?: { url: string; expiresAt: string } | null
  /**
   * The payment's receipt, attached to E2 (downpayment received) and E10
   * (fully paid) only: the same email, not one of its own.
   */
  receipt?: ReceiptAttachment | null
  /** Resend: reads a stored receipt's bytes, so the newest one is attached again. */
  loadStored?: (doc: { filename: string }) => Promise<Buffer | null>
}

export interface NotifyBusiness {
  id: number
  name?: unknown
  _status?: unknown
  listingNumber?: unknown
  issue?: unknown
  branchOf?: unknown
  pageLayout?: unknown
  contractStartsAt?: unknown
  contractEndsAt?: unknown
  submission?: {
    status?: string | null
    reference?: string | null
    ownerName?: string | null
    ownerEmail?: string | null
    submittedAt?: string | null
    rejectionKind?: string | null
    rejectionReason?: string | null
    rejectionReasonShared?: boolean | null
    payments?: PaymentEntry[] | null
    payment?: Record<string, unknown> | null
    terms?: {
      priceAtAcceptance?: number | null
      currency?: string | null
      termMonths?: number | null
      layout?: string | null
      issue?: string | null
      page?: string | null
    } | null
    [key: string]: unknown
  } | null
}

/** Whether the event still fits the business as it is now. */
const FITS: Record<PaymentEvent, (b: NotifyBusiness) => boolean> = {
  E1: (b) => b.submission?.status === 'awaiting_downpayment',
  E1c: (b) => b.submission?.status === 'awaiting_downpayment',
  E2: (b) =>
    ['pending', 'accepted', 'paid'].includes(String(b.submission?.status)) &&
    hasLiveDownpayment(b.submission?.payments ?? []),
  E3: (b) => b.submission?.status === 'accepted',
  E3paid: (b) => b.submission?.status === 'paid',
  E4: (b) => b.submission?.status === 'accepted',
  E5: (b) =>
    b.submission?.status === 'rejected' &&
    b.submission?.rejectionKind === 'not_accepted' &&
    ['refund_due', 'refunded'].includes(String(b.submission?.payment?.stage)),
  E6: (b) => b.submission?.status === 'rejected' && b.submission?.rejectionKind === 'unpaid',
  E7: (b) => b.submission?.status === 'lapsed',
  E9: (b) => ['awaiting_downpayment', 'accepted'].includes(String(b.submission?.status)),
  E10: (b) => b.submission?.status === 'paid',
  E8: (b) => b.submission?.status === 'approved' && b._status === 'published',
  E12: (b) =>
    ['awaiting_downpayment', 'pending', 'accepted', 'paid'].includes(String(b.submission?.status)),
  E11: (b) =>
    b.submission?.status === 'rejected' &&
    b.submission?.rejectionKind === 'not_accepted' &&
    (b.submission?.payments ?? []).some((e) => e.voided !== true && e.type === 'refund'),
}

export type EmailResult =
  /** Sent now (and the marker stamped). */
  | 'sent'
  /** Already sent once (marker set); nothing done. */
  | 'already-sent'
  /** The business is gone, or its state no longer fits the event. */
  | 'not-applicable'
  /** Nobody to send it to (no owner email). */
  | 'no-recipient'
  /** The send failed; the marker is left empty so it may be tried again. */
  | 'failed'

/** How the recorded downpayment came in, for the refund emails; null before one is recorded. */
export function refundMethod(entries: readonly PaymentEntry[]): 'whish' | 'cash' | null {
  const down = entries.find((e) => e.voided !== true && e.type === 'downpayment')
  if (!down?.method) return null
  return down.method === 'whish' ? 'whish' : 'cash'
}

const ARABIC = /[؀-ۿ]/

/** The form's language when known, else Arabic for an Arabic name, else English. */
export function emailLocaleFor(locale: unknown, ownerName: string): EmailLocale {
  if (locale === 'ar' || locale === 'en') return locale
  if (locale) return 'en'
  return ARABIC.test(ownerName) ? 'ar' : 'en'
}

const num = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

const dateOf = (v: unknown) => (typeof v === 'string' && v ? v : null)

const pageNumberOf = (b: NotifyBusiness, hint: number | null | undefined): number | null => {
  if (typeof b.listingNumber === 'number') return b.listingNumber
  if (typeof hint === 'number') return hint
  const lapsed = b.submission?.payment?.lapsedListingNumber
  return typeof lapsed === 'number' ? lapsed : null
}

interface SendOptions {
  /** Resend: send even when the marker is set. */
  force?: boolean
  /** An extra condition read under the lock (a job's time window). */
  guard?: (b: NotifyBusiness, now: Date) => boolean
  /** A history line to add in the marker's write (resend). */
  history?: EngineHistory
  /** Resend: the owner's copy only (E6 also goes to the team the first time). */
  ownerOnly?: boolean
}

/**
 * Sends the email of one event at most once (see the module comment). Never
 * throws: a failure is reported and answered 'failed'.
 */
export async function sendPaymentEmail(
  event: PaymentEvent,
  ctx: PaymentNotifyContext,
  options: SendOptions = {},
): Promise<EmailResult> {
  const { payload, businessId } = ctx
  const now = ctx.now ?? new Date()
  const marker = EMAIL_MARKERS[event]
  try {
    const settings = await getPlaceSettings(payload)
    return await runInTransaction(payload, async (req) => {
      await advisoryLock(req as PayloadRequest, placeSubmissionLockKey(businessId))
      const b = (await payload
        .findByID({ collection: 'businesses', id: businessId, depth: 0, req, overrideAccess: true })
        .catch(() => null)) as NotifyBusiness | null
      const submission = b?.submission
      if (!b || !submission) return 'not-applicable'
      if (!FITS[event](b)) return 'not-applicable'
      if (options.guard && !options.guard(b, now)) return 'not-applicable'
      const payment = submission.payment ?? {}
      if (!options.force && marker && payment[marker]) return 'already-sent'

      const ownerName = String(submission.ownerName ?? '')
      const price = num(payment.price, num(submission.terms?.priceAtAcceptance))
      // The form's magazine places (1 December 2026). One place reads as
      // before; several are listed one by one.
      const places = await findPlaces(payload, businessId, req as PayloadRequest)
      const titles =
        places.length > 1 ? await issueTitles(payload, places, req as PayloadRequest) : null
      const money = summarise(submission.payments ?? [], price)
      const facts = {
        locale: emailLocaleFor(ctx.locale, ownerName),
        ownerName,
        businessName: String(b.name ?? ''),
        reference: String(submission.reference ?? ''),
        pageNumber:
          places.length > 1
            ? null
            : places.length === 1
              ? (places[0]!.listingNumber ?? places[0]!.releasedNumber)
              : pageNumberOf(b, ctx.listingNumber),
        places:
          places.length > 1
            ? places.map((place) => ({
                issue: place.issue !== null ? (titles?.get(place.issue) ?? null) : null,
                layout: isPageLayout(place.pageLayout)
                  ? PAGE_LAYOUT_LABELS[place.pageLayout]
                  : null,
                page: place.page,
                number: place.listingNumber ?? place.releasedNumber,
              }))
            : null,
        // The labels the owner agreed to, copied into the terms at finish.
        layout: submission.terms?.layout || null,
        issue: submission.terms?.issue || null,
        page: submission.terms?.page || null,
        price,
        downpaymentAmount: num(payment.downpaymentAmount),
        received: money.received,
        refunded: money.refunded,
        stillToPay: money.stillToPay,
        currency: String(payment.currency ?? submission.terms?.currency ?? 'USD'),
        // The term the owner agreed to (copied at finish), else the Settings'.
        termMonths: num(submission.terms?.termMonths, settings.termMonths),
        downpaymentDueAt: dateOf(payment.downpaymentDueAt),
        balanceDueAt: dateOf(payment.balanceDueAt),
        // The days copied when the form was sent; the Settings for older rows.
        balanceDeadlineDays:
          typeof payment.balanceDeadlineDays === 'number' &&
          Number.isInteger(payment.balanceDeadlineDays) &&
          payment.balanceDeadlineDays > 0
            ? payment.balanceDeadlineDays
            : settings.balanceDeadlineDays,
        contractEndsAt: dateOf(b.contractEndsAt),
        sharedReason:
          submission.rejectionReasonShared === true
            ? String(submission.rejectionReason ?? '').trim() || null
            : null,
        paysBy: payment.method === 'cash' ? ('cash' as const) : ('whish' as const),
        // A refund goes back the way the downpayment came in (one payment,
        // one method): Whish to the number it came from, cash or desk at the
        // office. Empty until a downpayment is recorded.
        refundBy: refundMethod(submission.payments ?? []),
        photoLink: event === 'E1' ? (ctx.photoLink ?? null) : null,
        // The website-only form (7 December 2026): its own wording.
        website: submission.plan === 'website',
        // A paid extra branch (11 December 2026) is paid like one, but is a branch.
        branch: submission.plan === 'website' && b.branchOf != null,
        ...(ctx.placeChanges ? { placeChanges: ctx.placeChanges } : {}),
        formState: ['awaiting_downpayment', 'pending', 'accepted', 'paid'].includes(
          String(submission.status),
        )
          ? (submission.status as 'awaiting_downpayment' | 'pending' | 'accepted' | 'paid')
          : undefined,
        origin: siteOrigin(),
        businessId,
        now: now.toISOString(),
      }

      const to = submission.ownerEmail
      const team = event === 'E6' && !options.ownerOnly ? teamAlertAddress() : null
      if (!to && !team) return 'no-recipient'

      let ownerSent = false
      let teamSent = false
      if (to) {
        try {
          const email = paymentEmail(event, facts)
          // The receipt rides on the stage email of its payment.
          const kind = event === 'E2' ? 'downpayment' : event === 'E10' ? 'balance' : null
          const receipt =
            kind === null
              ? null
              : (ctx.receipt ??
                (ctx.loadStored
                  ? await loadReceiptAttachment({
                      payload,
                      businessId,
                      kind,
                      entries: submission.payments ?? [],
                      loadStored: ctx.loadStored,
                    })
                  : null))
          await payload.sendEmail({
            to,
            subject: email.subject,
            html: email.html,
            text: email.text,
            ...(receipt && kind
              ? {
                  attachments: [
                    {
                      filename: attachmentName(facts.reference, kind, receipt.contentType),
                      content: receipt.content,
                      contentType: receipt.contentType,
                    },
                  ],
                }
              : {}),
          } as never)
          ownerSent = true
          if (receipt) await markReceiptSent(payload, receipt.receiptId, null, now)
        } catch (error) {
          await reportError(error, {
            source: 'place-payment.email',
            level: 'warning',
            extra: { event, listingId: businessId },
          }).catch(() => {})
        }
      }
      if (team) {
        try {
          const email = unpaidTeamEmail(facts)
          await payload.sendEmail({
            to: team,
            subject: email.subject,
            html: email.html,
            text: email.text,
          })
          teamSent = true
        } catch (error) {
          await reportError(error, {
            source: 'place-payment.email.team',
            level: 'warning',
            extra: { event, listingId: businessId },
          }).catch(() => {})
        }
      }
      // The marker follows the owner's copy (the team's when there is no
      // owner email): a failed owner send stays retryable.
      if (!(to ? ownerSent : teamSent)) return 'failed'
      // An email sent every time (E9, E10) has no marker to stamp; a resend
      // of one still writes its history line.
      if (!marker && !options.history) return 'sent'

      const result = await payload.update({
        collection: 'businesses',
        where: {
          and: [
            { id: { equals: businessId } },
            { 'submission.status': { equals: submission.status } },
          ],
        },
        // The marker only: Payload fills every other key from the row as it
        // reads it inside this update (field-level beforeValidate), so an admin
        // edit that committed while the email was being sent is not undone.
        data: (marker
          ? { submission: { payment: { [marker]: now.toISOString() } } }
          : { submission: {} }) as never,
        depth: 0,
        req,
        overrideAccess: true,
        context: {
          skipAutoTranslate: true,
          skipQrGeneration: true,
          ...(options.history ? { [ENGINE_HISTORY_KEY]: options.history } : {}),
        },
      })
      if (result.errors?.length || result.docs.length === 0) {
        // The email is out; only the marker is missing.
        throw new Error(`The email marker could not be saved: ${JSON.stringify(result.errors)}`)
      }
      return 'sent'
    })
  } catch (error) {
    await reportError(error, {
      source: 'place-payment.notify',
      level: 'warning',
      extra: { event, listingId: businessId },
    }).catch(() => {})
    return 'failed'
  }
}

/** The email of an event, once (see sendPaymentEmail). */
export async function notifyPaymentEvent(
  event: PaymentEvent,
  ctx: PaymentNotifyContext,
): Promise<void> {
  const result = await sendPaymentEmail(event, ctx)
  ctx.payload.logger?.info?.(
    { event, businessId: ctx.businessId, result },
    `place payment email ${event}: ${result}`,
  )
}

/** Calls notifyPaymentEvent and swallows (reports) any failure. */
export async function notifyAfterChange(
  event: PaymentEvent,
  ctx: PaymentNotifyContext,
): Promise<void> {
  try {
    await notifyPaymentEvent(event, ctx)
  } catch (error) {
    await reportError(error, {
      source: 'place-payment.notify',
      level: 'warning',
      extra: { event, businessId: ctx.businessId },
    }).catch(() => {})
  }
}

export type ResendOutcome =
  | { ok: true }
  | {
      ok: false
      status: 400 | 403 | 409 | 500
      code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error'
      message: string
    }

const NOT_SENT: ResendOutcome = {
  ok: false,
  status: 500,
  code: 'error',
  message: 'The email could not be sent. Try again, or check Errors in the admin.',
}

const NO_RECIPIENT: ResendOutcome = {
  ok: false,
  status: 409,
  code: 'wrong-state',
  message: 'This submission has no owner email to send to.',
}

/**
 * Resend the email of the step a form is in (staff and admin): E1 while the
 * downpayment is awaited, E2 once it is received, E3 or E3paid once accepted,
 * E10 once fully paid, E8 once published, E5, E6 or the plain rejection once
 * rejected, E7 once lapsed (lib/payment-resend says which). Allowed only when
 * that is still the form's step; changes no status, adds a history line (who,
 * which email). The team's copy of E6 is not sent again.
 */
export async function resendPaymentEmail(args: {
  payload: Payload
  user: unknown
  businessId: unknown
  event: unknown
  /** Reads a stored receipt, so the email of the step goes with its receipt again. */
  loadStored?: (doc: { filename: string }) => Promise<Buffer | null>
  now?: Date
}): Promise<ResendOutcome> {
  if (!isStaffUser(args.user)) {
    return { ok: false, status: 403, code: 'not-staff', message: 'Staff only.' }
  }
  const id = Number(args.businessId)
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, status: 400, code: 'bad-input', message: 'Choose a business first.' }
  }
  if (!isResendEvent(args.event)) {
    return { ok: false, status: 400, code: 'bad-input', message: 'Choose an email to resend.' }
  }
  const event = args.event
  const by = (args.user as { id?: number | string }).id ?? null

  // Read once to check this is still the form's step (the panel may be stale);
  // the send itself checks the state again under the lock.
  const current = (await args.payload
    .findByID({ collection: 'businesses', id, depth: 0, overrideAccess: true })
    .catch(() => null)) as NotifyBusiness | null
  const sub = current?.submission
  const expected = sub
    ? resendEventFor({
        status: sub.status,
        stage: typeof sub.payment?.stage === 'string' ? sub.payment.stage : null,
        published: current?._status === 'published',
        entries: sub.payments ?? [],
        rejectionKind: sub.rejectionKind,
        submittedAt: sub.submittedAt,
      })
    : null
  const website = sub?.plan === 'website'
  const history: EngineHistory = {
    entries: [
      { step: 'email_resent', note: `Email resent: ${resendLabel(event, website)} (${event})` },
    ],
    by,
  }
  if (expected !== event) {
    return {
      ok: false,
      status: 409,
      code: 'wrong-state',
      message: expected
        ? `This form has moved on: the email to resend now is "${resendLabel(expected, website)}". Reload the page.`
        : 'There is no email to resend at this step.',
    }
  }

  if (event === 'R') {
    const result = await resendRejection(args.payload, id, history)
    if (result === 'sent') return { ok: true }
    return result === 'no-recipient' ? NO_RECIPIENT : NOT_SENT
  }

  const result = await sendPaymentEmail(
    event,
    {
      payload: args.payload,
      businessId: id,
      now: args.now,
      ...(args.loadStored ? { loadStored: args.loadStored } : {}),
    },
    { force: true, ownerOnly: true, history },
  )
  if (result === 'sent') return { ok: true }
  if (result === 'not-applicable') {
    return {
      ok: false,
      status: 409,
      code: 'wrong-state',
      message: 'This form has moved on since the page was opened. Reload the page.',
    }
  }
  if (result === 'no-recipient') return NO_RECIPIENT
  return NOT_SENT
}

/**
 * The plain "not accepted" email again (a form rejected before anything was
 * paid), with the reason only if staff chose to share it, and a history line.
 */
async function resendRejection(
  payload: Payload,
  businessId: number,
  history: EngineHistory,
): Promise<'sent' | 'no-recipient' | 'failed'> {
  try {
    return await runInTransaction(payload, async (req) => {
      await advisoryLock(req as PayloadRequest, placeSubmissionLockKey(businessId))
      const b = (await payload
        .findByID({ collection: 'businesses', id: businessId, depth: 0, req, overrideAccess: true })
        .catch(() => null)) as NotifyBusiness | null
      const sub = b?.submission
      if (!b || !sub || sub.status !== 'rejected' || sub.rejectionKind !== 'not_accepted') {
        return 'failed'
      }
      const to = sub.ownerEmail
      if (!to) return 'no-recipient'
      const ownerName = String(sub.ownerName ?? '')
      const email = placeRejectionEmail({
        ownerName,
        businessName: String(b.name ?? ''),
        reference: String(sub.reference ?? ''),
        reason: String(sub.rejectionReason ?? ''),
        shareReason: sub.rejectionReasonShared === true,
        locale: emailLocaleFor(undefined, ownerName),
        origin: siteOrigin(),
      })
      await payload.sendEmail({ to, subject: email.subject, html: email.html, text: email.text })
      await payload.update({
        collection: 'businesses',
        id: businessId,
        data: { submission: {} } as never,
        depth: 0,
        req,
        overrideAccess: true,
        context: {
          skipAutoTranslate: true,
          skipQrGeneration: true,
          [ENGINE_HISTORY_KEY]: history,
        },
      })
      return 'sent'
    })
  } catch (error) {
    await reportError(error, {
      source: 'place-rejection.email',
      level: 'warning',
      extra: { event: 'R', listingId: businessId },
    }).catch(() => {})
    return 'failed'
  }
}
