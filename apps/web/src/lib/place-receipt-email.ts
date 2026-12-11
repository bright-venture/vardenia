import { oneLine } from './email-content'
import { magazineGreeting, renderMagazineEmail, type MagazineEmailLocale } from './magazine-email'
import { formatMoney } from './place-payment-rules'
import type { PlaceSubmissionEmail } from './place-submission-email'

/**
 * The email that carries a payment receipt to the business owner (staff upload
 * the receipt; lib/place-payment-receipt sends it). Pure, so the wording and
 * the escaping are tested without sending anything. English and Arabic, like
 * the other payment emails; the receipt itself is the attachment.
 *
 * The website-only form has one payment of the full price, so its downpayment
 * is just "the payment".
 */

export interface ReceiptEmailFacts {
  locale: MagazineEmailLocale
  ownerName: string
  businessName: string
  /** VD-<n>. */
  reference: string
  entryType: 'downpayment' | 'balance'
  amount: number
  currency: string
  /** When the payment was received, already written for the owner. */
  receivedOn: string
  website?: boolean
  origin: string
}

interface Words {
  subject: string
  heading: string
  intro: string
  attached: string
  labels: { reference: string; business: string; payment: string; amount: string; date: string }
  kind: string
}

const kindOf = (f: ReceiptEmailFacts, ar: boolean): string => {
  if (f.entryType === 'balance') return ar ? 'الدفعة المتبقية' : 'Payment of the rest'
  if (f.website) return ar ? 'الدفعة' : 'Payment'
  return ar ? 'الدفعة المقدمة' : 'Downpayment'
}

function wordsFor(f: ReceiptEmailFacts): Words {
  const ar = f.locale === 'ar'
  const kind = kindOf(f, ar)
  const money = formatMoney(f.amount, f.currency)
  if (ar) {
    return {
      subject: `إيصال الدفع: ${f.businessName}`,
      heading: `إيصال ${kind}`,
      intro: `شكرًا لك. استلمنا ${kind} بمبلغ ${money} عن ${f.businessName} (${f.reference}).`,
      attached: 'إيصال الدفع مرفق بهذه الرسالة.',
      labels: {
        reference: 'المرجع',
        business: 'النشاط',
        payment: 'الدفعة',
        amount: 'المبلغ',
        date: 'تاريخ الاستلام',
      },
      kind,
    }
  }
  const lower = kind.toLowerCase()
  return {
    subject: `Your receipt: ${f.businessName}`,
    heading: `Receipt for your ${lower}`,
    intro: `Thank you. We received your ${lower} of ${money} for ${f.businessName} (${f.reference}).`,
    attached: 'Your receipt is attached to this email.',
    labels: {
      reference: 'Reference',
      business: 'Business',
      payment: 'Payment',
      amount: 'Amount',
      date: 'Received on',
    },
    kind,
  }
}

export function receiptEmail(f: ReceiptEmailFacts): PlaceSubmissionEmail {
  const w = wordsFor(f)
  const rows: [string, string][] = [
    [w.labels.reference, f.reference],
    [w.labels.business, f.businessName],
    [w.labels.payment, w.kind],
    [w.labels.amount, formatMoney(f.amount, f.currency)],
    ...(f.receivedOn ? ([[w.labels.date, f.receivedOn]] as [string, string][]) : []),
  ]
  return {
    subject: oneLine(w.subject),
    ...renderMagazineEmail({
      locale: f.locale,
      origin: f.origin,
      heading: w.heading,
      intro: [magazineGreeting(f.ownerName, f.locale), w.intro, w.attached],
      details: { heading: w.heading, rows },
    }),
  }
}
