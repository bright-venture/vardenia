import { describe, expect, it, vi } from 'vitest'
import { emailVenueOnMove } from '../collections/Statements'
import { paymentEmailContent, statementEmailContent } from './statement-email'
import { sameOrigin } from './billing-auth'

const content = statementEmailContent({
  number: 'VRD-2026-0007',
  businessName: 'Em Sherif',
  period: '2026-10',
  total: 312.5,
  lineCount: 41,
  dueAt: new Date('2026-11-23T10:00:00Z'),
  url: 'https://vardenia.com/partner/statements/7',
})

describe('the statement email', () => {
  it('says how much, for which month, and by when', () => {
    expect(content.subject).toBe('Vardenia statement VRD-2026-0007 - October 2026')
    expect(content.text).toContain('$312.50')
    expect(content.text).toContain('41 bookings at Em Sherif')
    expect(content.text).toContain('23 November 2026')
  })

  it('tells the venue it can question a line, and where', () => {
    expect(content.text).toContain('question it on the statement page within 7 days')
    expect(content.text).toContain('https://vardenia.com/partner/statements/7')
  })

  it('carries the Arabic too, since we have never asked a venue which it reads', () => {
    expect(content.html).toContain('dir="rtl"')
    expect(content.text).toContain('كشف حسابك')
  })

  it('escapes a venue name before it reaches the HTML', () => {
    const risky = statementEmailContent({
      number: 'VRD-2026-0008',
      businessName: '<b>Bar</b>',
      period: '2026-10',
      total: 1,
      lineCount: 1,
      dueAt: new Date('2026-11-23T10:00:00Z'),
      url: 'https://vardenia.com/partner/statements/8',
    })
    expect(risky.html).not.toContain('<b>Bar</b>')
    expect(risky.html).toContain('&lt;b&gt;Bar&lt;/b&gt;')
  })
})

describe('the staff billing forms', () => {
  const post = (origin?: string) =>
    new Request('https://vardenia.com/billing/generate', {
      method: 'POST',
      headers: origin ? { origin } : {},
    })

  it('accept a post from the site itself', () => {
    expect(sameOrigin(post('https://vardenia.com'))).toBe(true)
    expect(sameOrigin(post())).toBe(true)
  })

  it('refuse one from anywhere else', () => {
    expect(sameOrigin(post('https://evil.example'))).toBe(false)
  })
})

describe('the payment email', () => {
  const input = {
    number: 'VRD-2026-0002',
    businessName: '<b>Bar</b>',
    period: '2026-12',
    total: 16,
    paidAt: new Date('2026-12-24T12:00:00Z'),
    method: 'whish',
    reference: '23624642726',
    url: 'https://vardenia.com/partner/statements/2',
  }

  it('says what was received, when and how, in both languages', () => {
    const { subject, text, html } = paymentEmailContent(input)
    expect(subject).toBe('Vardenia payment received VRD-2026-0002 - December 2026')
    for (const part of ['$16.00', '24 December 2026', 'Whish', '23624642726', input.url, 'استلمنا'])
      expect(text).toContain(part)
    expect(html).toContain('dir="rtl"')
    expect(html).not.toContain('<b>Bar</b>')
  })

  it('leaves out how it was paid when staff did not say', () => {
    const { text } = paymentEmailContent({ ...input, method: null, reference: null })
    expect(text).not.toContain('Paid by')
    expect(text).not.toContain('Payment reference')
  })
})

describe('which email a move sends', () => {
  const subjects = async (was: string | undefined, now: string, context = {}) => {
    const sendEmail = vi.fn<(mail: { subject: string }) => Promise<void>>(async () => {})
    await emailVenueOnMove({
      doc: {
        id: 2,
        number: 'VRD-2026-0002',
        business: 3,
        period: '2026-12',
        status: now,
        total: 16,
        dueAt: '2027-01-08T10:00:00Z',
        paidAt: '2026-12-24T12:00:00Z',
      },
      previousDoc: { status: was },
      context,
      req: {
        payload: {
          find: async () => ({ docs: [{ email: 'venue@example.test' }] }),
          findByID: async () => ({ name: 'Bar' }),
          sendEmail,
        },
      },
    } as never)
    return sendEmail.mock.calls.map(([mail]) => mail.subject.replace(/ VRD.*/, ''))
  }

  it('the statement when sent, the receipt when paid, and one of each only', async () => {
    expect(await subjects('draft', 'sent')).toEqual(['Vardenia statement'])
    expect(await subjects('sent', 'paid')).toEqual(['Vardenia payment received'])
    expect(await subjects('paid', 'paid')).toEqual([])
    expect(await subjects('sent', 'sent')).toEqual([])
  })

  it('nothing when a payment is undone, a statement voided, or email is off', async () => {
    expect(await subjects('paid', 'sent')).toEqual([])
    expect(await subjects('sent', 'void')).toEqual([])
    expect(await subjects('sent', 'paid', { skipStatementEmail: true })).toEqual([])
  })
})
