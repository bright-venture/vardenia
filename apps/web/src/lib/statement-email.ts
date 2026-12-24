import type { Payload } from 'payload'
import { DISPUTE_DAYS, PAYMENT_DAYS } from '@vardenia/core'
import { siteOrigin } from './auth-email'
import { beirutCalendarDayLabel, beirutDate } from './beirut'
import { renderSimpleEmail } from './magazine-email'
import { reportError } from './report'
import { paidBy } from './statement-format'

/**
 * Tells a venue its monthly statement is ready: how much, by when, and where to
 * read it line by line.
 *
 * English and Arabic in one message, like every other email to a venue: we have
 * never asked a partner which they read, so neither is guessed.
 *
 * The lines themselves are not in the email. They are on the statement page,
 * where each one can be questioned, and an email listing forty bookings is one
 * nobody scrolls to the bottom of.
 */

export interface StatementEmailInput {
  number: string
  businessName: string
  period: string
  total: number
  lineCount: number
  dueAt: Date
  url: string
}

const dollars = (amount: number) =>
  `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "2026-10" as "October 2026" and "تشرين الأول 2026". */
function monthName(period: string, locale: 'en' | 'ar'): string {
  const [year, month] = period.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, 15))
  return date.toLocaleDateString(locale === 'ar' ? 'ar-LB' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function statementEmailContent(input: StatementEmailInput) {
  const monthEn = monthName(input.period, 'en')
  const monthAr = monthName(input.period, 'ar')
  const dueEn = beirutCalendarDayLabel(beirutDate(input.dueAt), 'en')
  const dueAr = beirutCalendarDayLabel(beirutDate(input.dueAt), 'ar')
  const total = dollars(input.total)

  const subject = `Vardenia statement ${input.number} - ${monthEn}`

  const leadEn = `Your Vardenia statement for ${monthEn} is ready: ${input.lineCount} booking${input.lineCount === 1 ? '' : 's'} at ${input.businessName}, ${total} in total.`
  const stepsEn = `If a line is wrong, you can question it on the statement page within ${DISPUTE_DAYS} days. Please pay within ${PAYMENT_DAYS} days, by ${dueEn}.`
  const leadAr = `كشف حسابك من فاردينيا عن ${monthAr} جاهز: ${input.lineCount} حجز في ${input.businessName}، والمجموع ${total}.`
  const stepsAr = `إذا كان أي سطر غير صحيح، يمكنك الاعتراض عليه في صفحة الكشف خلال ${DISPUTE_DAYS} أيام. يرجى الدفع خلال ${PAYMENT_DAYS} يوماً، قبل ${dueAr}.`

  const rows: [string, string][] = [
    ['Statement', input.number],
    ['Month', monthEn],
    ['Total', total],
    ['Due', dueEn],
  ]

  const text = [
    leadEn,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    stepsEn,
    '',
    input.url,
    '',
    '---',
    '',
    leadAr,
    stepsAr,
    '',
    input.url,
    '',
    'Vardenia',
  ].join('\n')

  // The Tourism Magazine design, English then Arabic (2 December 2026).
  const { html } = renderSimpleEmail({
    locale: 'en',
    heading: `Statement for ${monthEn}`,
    paragraphs: [leadEn],
    highlights: [
      { label: 'Total', value: total, amount: true },
      { label: 'Due', value: dueEn },
    ],
    rows: rows.filter(([label]) => label === 'Statement' || label === 'Month'),
    link: { href: input.url, label: 'Open the statement · افتح الكشف' },
    after: [stepsEn, { text: leadAr, dir: 'rtl' }, { text: stepsAr, dir: 'rtl' }],
  })

  return { subject, html, text }
}

export interface PaymentEmailInput {
  number: string
  businessName: string
  period: string
  total: number
  paidAt: Date
  /** As stored: whish, bank, card, cash. Empty when staff did not say. */
  method: string | null
  reference: string | null
  url: string
}

/**
 * Tells a venue its payment was received (24 December 2026).
 *
 * The button opens the statement page, not the receipt itself: that page asks
 * a signed-out partner to sign in and carries the receipt link, while the
 * receipt answers "Not found" to anyone who is not signed in.
 */
export function paymentEmailContent(input: PaymentEmailInput) {
  const monthEn = monthName(input.period, 'en')
  const monthAr = monthName(input.period, 'ar')
  const paidEn = beirutCalendarDayLabel(beirutDate(input.paidAt), 'en')
  const total = dollars(input.total)

  const subject = `Vardenia payment received ${input.number} - ${monthEn}`
  const leadEn = `We received your payment of ${total} for the ${monthEn} statement of ${input.businessName}. Nothing is left to pay on it.`
  const stepsEn = 'Your receipt is on the statement page, to print or save as PDF.'
  const leadAr = `استلمنا دفعتك بقيمة ${total} عن كشف ${monthAr} لـ ${input.businessName}. لم يبقَ أي مبلغ مستحق على هذا الكشف.`
  const stepsAr = 'تجد الإيصال في صفحة الكشف، للطباعة أو الحفظ بصيغة PDF.'

  const rows = (
    [
      ['Statement', input.number],
      ['Month', monthEn],
      ['Paid by', paidBy(input.method)],
      ['Payment reference', input.reference?.trim() ?? ''],
    ] as [string, string][]
  ).filter(([, value]) => value)

  const text = [
    leadEn,
    '',
    `Amount received: ${total}`,
    `Paid on: ${paidEn}`,
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    stepsEn,
    '',
    input.url,
    '',
    '---',
    '',
    leadAr,
    stepsAr,
    '',
    input.url,
    '',
    'Vardenia',
  ].join('\n')

  const { html } = renderSimpleEmail({
    locale: 'en',
    heading: 'Payment received',
    paragraphs: [leadEn],
    highlights: [
      { label: 'Amount received', value: total, amount: true },
      { label: 'Paid on', value: paidEn },
    ],
    rows,
    link: { href: input.url, label: 'See your receipt · عرض الإيصال' },
    after: [stepsEn, { text: leadAr, dir: 'rtl' }, { text: stepsAr, dir: 'rtl' }],
  })

  return { subject, html, text }
}

interface StatementDoc {
  id: number | string
  number?: string | null
  business?: unknown
  period?: string | null
  total?: number | null
  dueAt?: string | null
  paidAt?: string | null
  paymentMethod?: string | null
  paymentReference?: string | null
  lines?: unknown[] | null
}

const idOf = (value: unknown): string | number | null => {
  if (typeof value === 'string' || typeof value === 'number') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'string' || typeof id === 'number' ? id : null
}

/**
 * Sends one email about a statement to every account that manages the venue.
 *
 * Returns how many were sent. None is not an error: a venue with no partner
 * account yet still gets its statement, by hand, and the team sees the count.
 */
async function emailVenue(
  payload: Payload,
  doc: StatementDoc,
  source: string,
  write: (businessName: string) => { subject: string; html: string; text: string },
): Promise<number> {
  const businessId = idOf(doc.business)
  if (businessId === null) return 0

  const [owners, business] = await Promise.all([
    payload.find({
      collection: 'business-users',
      where: { businesses: { in: [businessId] } },
      limit: 20,
      depth: 0,
      overrideAccess: true,
    }),
    payload
      .findByID({
        collection: 'businesses',
        id: businessId,
        depth: 0,
        overrideAccess: true,
        trash: true,
      })
      .catch(() => null),
  ])
  const { subject, html, text } = write(
    String((business as { name?: unknown } | null)?.name ?? 'your listing'),
  )

  let sent = 0
  for (const owner of owners.docs) {
    const to = String((owner as { email?: unknown }).email ?? '')
    if (!to) continue
    try {
      await payload.sendEmail({ to, subject, html, text })
      sent += 1
    } catch (error) {
      await reportError(error, { source, extra: { statement: doc.id } })
    }
  }
  return sent
}

const statementUrl = (doc: StatementDoc) => `${siteOrigin()}/partner/statements/${doc.id}`

/** The month's statement, when it is first sent. */
export async function sendStatementEmail(payload: Payload, doc: StatementDoc): Promise<number> {
  const { dueAt } = doc
  if (!dueAt) return 0
  return emailVenue(payload, doc, 'billing.statement-email', (businessName) =>
    statementEmailContent({
      number: String(doc.number ?? ''),
      businessName,
      period: String(doc.period ?? ''),
      total: Number(doc.total ?? 0),
      lineCount: doc.lines?.length ?? 0,
      dueAt: new Date(dueAt),
      url: statementUrl(doc),
    }),
  )
}

/** That its payment was received, when staff record it. */
export async function sendPaymentEmail(payload: Payload, doc: StatementDoc): Promise<number> {
  return emailVenue(payload, doc, 'billing.payment-email', (businessName) =>
    paymentEmailContent({
      number: String(doc.number ?? ''),
      businessName,
      period: String(doc.period ?? ''),
      total: Number(doc.total ?? 0),
      paidAt: doc.paidAt ? new Date(doc.paidAt) : new Date(),
      method: doc.paymentMethod ?? null,
      reference: doc.paymentReference ?? null,
      url: statementUrl(doc),
    }),
  )
}
