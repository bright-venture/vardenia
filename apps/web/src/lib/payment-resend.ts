import { hasLiveDownpayment, type PaymentEntry } from './place-payment-rules'

/**
 * Which email of the Magazine Places payment staff may send again, for each
 * step (1 December 2026). Before, only "pay the downpayment" (E1) and "pay
 * the rest" (E3) could be resent; now the email of the step the form is in
 * can be, so an owner who lost one gets it again.
 *
 * Pure, and shared by the admin panel (which button to show, what it says)
 * and the server (which email it may send). The server still checks the
 * state again under the form's lock before it sends anything.
 *
 * `R` is the plain "not accepted" email of a form rejected before anything
 * was paid (lib/place-rejection); the rest are the payment emails
 * (lib/place-payment-notify). Reminders (E1c, E4) and "new deadline" (E9) are
 * never resent on their own: E1 and E3 carry the same deadline and how to pay.
 */
export type ResendEvent =
  'E1' | 'E2' | 'E3' | 'E3paid' | 'E5' | 'E6' | 'E7' | 'E8' | 'E10' | 'E11' | 'R'

export const RESEND_EVENTS: readonly ResendEvent[] = [
  'E1',
  'E2',
  'E3',
  'E3paid',
  'E5',
  'E6',
  'E7',
  'E8',
  'E10',
  'E11',
  'R',
]

/** The email in staff words, for the button, the confirm text and the history. */
export const RESEND_LABELS: Record<ResendEvent, string> = {
  E1: 'pay the downpayment',
  E2: 'we received your downpayment',
  E3: 'accepted: pay the rest',
  E3paid: 'accepted, nothing more to pay',
  E5: 'not accepted, the downpayment is returned',
  E6: 'did not pay the rest, the application has ended',
  E7: 'the time to pay the downpayment is over',
  E8: 'your place is published',
  E10: 'payment received, fully paid',
  E11: 'we returned your downpayment',
  R: 'not accepted',
}

/**
 * The same emails on the website-only form (8 December 2026): one payment of
 * the full price, so no downpayment and no "rest".
 */
const WEBSITE_RESEND_LABELS: Partial<Record<ResendEvent, string>> = {
  E1: 'pay the full amount',
  E2: 'we received your payment',
  E5: 'not accepted, the payment is returned',
  E7: 'the time to pay is over',
  E11: 'we returned your payment',
}

/** The email in staff words for this form: website-only wording when `website`. */
export const resendLabel = (event: ResendEvent, website = false): string =>
  (website ? WEBSITE_RESEND_LABELS[event] : undefined) ?? RESEND_LABELS[event]

export interface ResendState {
  status: string | null | undefined
  stage?: string | null
  published: boolean
  entries: readonly PaymentEntry[]
  rejectionKind?: string | null
  /** When the owner sent the form; a form rejected while still being filled in got no email. */
  submittedAt?: string | null
}

const liveBalance = (entries: readonly PaymentEntry[]) =>
  entries.some((e) => e.voided !== true && e.type === 'balance')

/** The email staff may send again in this state, or null when there is none. */
export function resendEventFor(state: ResendState): ResendEvent | null {
  if (state.published) return state.status === 'approved' ? 'E8' : null
  switch (state.status) {
    case 'awaiting_downpayment':
      return 'E1'
    case 'pending':
      // A waived downpayment sent no "received" email: nothing to resend.
      return hasLiveDownpayment(state.entries) ? 'E2' : null
    case 'accepted':
      return 'E3'
    case 'paid':
      // Paid by recording the rest (E10), or accepted with the downpayment
      // already covering the price (E3paid).
      return liveBalance(state.entries) ? 'E10' : 'E3paid'
    case 'lapsed':
      return 'E7'
    case 'rejected':
      if (state.rejectionKind === 'unpaid') return 'E6'
      if (state.rejectionKind !== 'not_accepted') return null
      // Still to return: "not accepted, we will return $X" with what is left.
      // All returned: "we returned your downpayment" with the real amount
      // (E5 would read $0 then).
      if (state.stage === 'refund_due') return 'E5'
      if (state.stage === 'refunded') return 'E11'
      return state.submittedAt ? 'R' : null
    default:
      return null
  }
}

export const isResendEvent = (value: unknown): value is ResendEvent =>
  typeof value === 'string' && (RESEND_EVENTS as readonly string[]).includes(value)
