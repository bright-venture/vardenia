import { describe, expect, it } from 'vitest'
import { receiptEmail, type ReceiptEmailFacts } from './place-receipt-email'

const facts: ReceiptEmailFacts = {
  locale: 'en',
  ownerName: 'Maya',
  businessName: 'Cedar <b>House</b>',
  reference: 'VD-12',
  entryType: 'downpayment',
  amount: 500,
  currency: 'USD',
  receivedOn: '4 December 2026',
  origin: 'https://example.test',
}

describe('receiptEmail', () => {
  it('names the business, the amount and says the receipt is attached', () => {
    const e = receiptEmail(facts)
    expect(e.subject).toBe('Your receipt: Cedar <b>House</b>')
    expect(e.text).toContain('$500')
    expect(e.text).toContain('VD-12')
    expect(e.text).toContain('attached')
  })

  it('escapes the business name in the HTML', () => {
    expect(receiptEmail(facts).html).not.toContain('<b>House</b>')
  })

  it('words the rest as the rest, and the website form as just the payment', () => {
    expect(receiptEmail({ ...facts, entryType: 'balance' }).text).toContain('Payment of the rest')
    const site = receiptEmail({ ...facts, website: true }).text
    expect(site).toContain('Payment')
    expect(site).not.toContain('Downpayment')
  })

  it('writes Arabic right to left', () => {
    const e = receiptEmail({ ...facts, locale: 'ar' })
    expect(e.text).toContain('مرفق')
    expect(e.html).toContain('dir="rtl"')
  })
})
