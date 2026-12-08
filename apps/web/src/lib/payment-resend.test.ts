import { describe, expect, it } from 'vitest'
import type { PaymentEntry } from './place-payment-rules'
import {
  RESEND_EVENTS,
  RESEND_LABELS,
  isResendEvent,
  resendEventFor,
  resendLabel,
} from './payment-resend'

const down: PaymentEntry = { type: 'downpayment', amount: 500 }
const rest: PaymentEntry = { type: 'balance', amount: 500 }

const state = (status: string | null, over: Partial<Parameters<typeof resendEventFor>[0]> = {}) =>
  resendEventFor({ status, published: false, entries: [], ...over })

describe('resendEventFor: the email of each payment step', () => {
  it('names the email of the step the form is in', () => {
    expect(state('awaiting_downpayment')).toBe('E1')
    expect(state('pending', { entries: [down] })).toBe('E2')
    expect(state('accepted', { entries: [down] })).toBe('E3')
    expect(state('paid', { entries: [down, rest] })).toBe('E10')
    expect(state('paid', { entries: [{ ...down, amount: 1000 }] })).toBe('E3paid')
    expect(state('lapsed')).toBe('E7')
    expect(state('approved', { published: true })).toBe('E8')
  })

  it('names the email of each rejection', () => {
    expect(state('rejected', { rejectionKind: 'unpaid', stage: 'kept' })).toBe('E6')
    expect(state('rejected', { rejectionKind: 'not_accepted', stage: 'refund_due' })).toBe('E5')
    // All returned: "we returned your downpayment", with the real amount.
    expect(state('rejected', { rejectionKind: 'not_accepted', stage: 'refunded' })).toBe('E11')
    expect(
      state('rejected', {
        rejectionKind: 'not_accepted',
        stage: 'none',
        submittedAt: '2026-11-24T12:00:00.000Z',
      }),
    ).toBe('R')
  })

  it('offers nothing where no email was sent', () => {
    // A waived downpayment sent no "received" email.
    expect(state('pending', { stage: 'waived' })).toBeNull()
    // An undone downpayment does not count.
    expect(state('pending', { entries: [{ ...down, voided: true }] })).toBeNull()
    // Rejected while still being filled in: the owner sent nothing, got nothing.
    expect(state('rejected', { rejectionKind: 'not_accepted', stage: 'none' })).toBeNull()
    for (const status of ['incomplete', 'abandoned', 'expired', null]) {
      expect(state(status)).toBeNull()
    }
    // Published but not from the paid flow (a renewal, a staff-made listing).
    expect(state('expired', { published: true })).toBeNull()
  })

  it('knows its emails and has words for each', () => {
    for (const event of RESEND_EVENTS) {
      expect(isResendEvent(event)).toBe(true)
      expect(RESEND_LABELS[event]).toBeTruthy()
    }
    for (const bad of ['E1c', 'E4', 'E9', 'e1', '', null, 3]) {
      expect(isResendEvent(bad)).toBe(false)
    }
  })
})

describe('resendLabel: the website-only form (8 December 2026)', () => {
  it('names the full payment, never the downpayment, on a website form', () => {
    expect(resendLabel('E1', true)).toBe('pay the full amount')
    expect(resendLabel('E2', true)).toBe('we received your payment')
    for (const event of RESEND_EVENTS) expect(resendLabel(event, true)).not.toMatch(/downpayment/)
  })

  it('keeps the magazine wording otherwise', () => {
    expect(resendLabel('E1')).toBe('pay the downpayment')
    expect(resendLabel('E1', false)).toBe(RESEND_LABELS.E1)
  })
})
