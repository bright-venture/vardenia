import { oneLine, type EmailParagraph } from './email-content'
import {
  magazineGreeting,
  renderMagazineEmail,
  reservationDetailsHeading,
  type EmailHighlight,
  type MagazineEmailLocale,
} from './magazine-email'
import { formatMoney } from './place-payment-rules'
import type { PaymentEvent } from './place-payment-notify'
import type { PlaceSubmissionEmail } from './place-submission-email'

/**
 * The payment emails of the Magazine Places form (spec v4, Task 10): pure
 * builders, so the wording and the escaping can be tested
 * without sending anything. lib/place-payment-notify reads the business and
 * sends them.
 *
 * English and Arabic; any other language gets English, left to right. Every
 * owner email carries the reference (VD-n), the page (or listing) number, the amounts and
 * the deadline that matters; the ones that ask for money also carry the
 * company's payment instructions (no WhatsApp link and no Whish number: Whish
 * is paid in its own Vardenia app).
 *
 * The shared magazine layout escapes dynamic copy before rendering it.
 */

export type EmailLocale = MagazineEmailLocale

/** One magazine place as an email shows it. */
export interface EmailPlace {
  issue: string | null
  layout: string | null
  page: string | null
  number: number | null
}

/** One change staff made to a form's places, for the "places changed" email (E12). */
export interface PlaceChangeFact {
  kind: 'removed' | 'added' | 'moved'
  place: EmailPlace
  /** A move: where the place was. */
  from?: EmailPlace
}

/** Whether the email is about a form of more than one place. */
const manyPlaces = (f: PaymentEmailFacts) => (f.places?.length ?? 0) > 1

export interface PaymentEmailFacts {
  locale: EmailLocale
  ownerName: string
  businessName: string
  /** VD-<n>. */
  reference: string
  /** The page number, or null when there is none to show. */
  pageNumber: number | null
  /** The layout label and the issue title the owner bought, when known (not for older listings). */
  layout?: string | null
  issue?: string | null
  /** Where the slot sits, as the terms keep it ("Page 62, position 3", "Pages 62-63"). */
  page?: string | null
  /**
   * Every place of a form with more than one (1 December 2026), in the form's
   * order. Then each gets its own line, the single number is not shown
   * (pageNumber is null) and "the reservation" is what is released.
   */
  places?: EmailPlace[] | null
  /** E12: what staff changed, in the order they were listed. */
  placeChanges?: PlaceChangeFact[]
  /** E12: where the form stands now, which decides what the owner is asked to pay. */
  formState?: 'awaiting_downpayment' | 'pending' | 'accepted' | 'paid'
  price: number
  downpaymentAmount: number
  /** Downpayment and rest received (undone lines not counted). */
  received: number
  refunded: number
  stillToPay: number
  currency: string
  downpaymentDueAt: string | null
  balanceDueAt: string | null
  /** Days to pay the rest once accepted (the submission's copy, else Settings). */
  balanceDeadlineDays: number
  /** The term in months the owner agreed to (Settings, copied at finish); 12 reads "one year". */
  termMonths?: number
  /** E8: when the listing's year ends. */
  contractEndsAt?: string | null
  /** E5: the reason staff chose to share, already checked. */
  sharedReason?: string | null
  /**
   * How the owner said on the form they will pay the downpayment (28 November
   * 2026): Whish (the default, and for older rows) or cash at the office or
   * the kiosk. The rest is always offered both ways ('either', set inside this
   * module for the rest's emails).
   */
  paysBy?: 'whish' | 'cash' | 'either' | null
  /**
   * How the downpayment actually came in (the method staff recorded on it):
   * a refund goes back the same way. Empty before it is recorded; the owner's
   * choice is used then.
   */
  refundBy?: 'whish' | 'cash' | null
  /** siteOrigin() */
  origin: string
  /**
   * The website-only form (7 December 2026): one payment of the full price,
   * no magazine place. Its emails have their own copy (WEBSITE_EN, WEBSITE_AR).
   */
  website?: boolean
  /** A paid extra branch of the owner's brand (paid like a website listing). */
  branch?: boolean
  /** E6 team copy: the listing's id for the admin link. */
  businessId?: number
  /** When the email is written (ISO); E6 says "the deadline was" only once it has passed. */
  now?: string
  /**
   * E1: the "add your photos later" link, when the form was sent without a
   * photo (lib/place-photo-later). Only E1 shows it.
   */
  photoLink?: { url: string; expiresAt: string } | null
}

const EMAIL_TIME_ZONE = 'Asia/Beirut'

/** A date as the owner reads it, in Lebanon's time zone. */
export function emailDate(iso: string | null | undefined, locale: EmailLocale): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(locale === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: EMAIL_TIME_ZONE,
  })
}

/**
 * The downpayment deadline as the owner reads it: the date and the time, in
 * Lebanon's time zone ("8 December 2026, 9:30 pm"). Since the deadline is set
 * in hours (1 December 2026) it can fall within the same day, so the date
 * alone is not enough.
 */
export function emailDueTime(iso: string | null | undefined, locale: EmailLocale): string {
  const date = emailDate(iso, locale)
  if (!date) return ''
  const time = new Date(iso as string).toLocaleTimeString(
    locale === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB',
    { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Beirut' },
  )
  return `${date}, ${time}`
}

const amount = (n: number, currency: string) => formatMoney(n, currency)
const leftToRight = (value: string) => `\u2066${value}\u2069`
const arabicAmount = (n: number, currency: string) => leftToRight(amount(n, currency))

/** Arabic count of days, with the noun the number takes. */
function arabicDays(n: number): string {
  switch (new Intl.PluralRules('ar').select(n)) {
    case 'one':
      return 'يوم واحد'
    case 'two':
      return 'يومين'
    case 'few':
      return `${n} أيام`
    case 'many':
      return `${n} يومًا`
    default:
      return `${n} يوم`
  }
}

/**
 * "within 1 month (30 days)", "within 2 months (60 days)" or "within 45 days",
 * from the Settings days (in Arabic: "خلال شهر واحد (30 يومًا)").
 */
export function withinDays(days: number, locale: EmailLocale): string {
  const months = days > 0 && days % 30 === 0 ? days / 30 : 0
  if (locale === 'ar') {
    const month = months === 1 ? 'شهر واحد' : months === 2 ? 'شهرين' : `${months} أشهر`
    return months > 0 && months <= 10
      ? `خلال ${month} (${arabicDays(days)})`
      : `خلال ${arabicDays(days)}`
  }
  if (months > 0) return `within ${months} month${months === 1 ? '' : 's'} (${days} days)`
  return `within ${days} day${days === 1 ? '' : 's'}`
}

/** E6 by the job: the deadline has come. Staff may also reject earlier, by hand. */
const balanceDeadlinePassed = (f: PaymentEmailFacts) => {
  const due = f.balanceDueAt ? new Date(f.balanceDueAt).getTime() : Number.NaN
  const now = f.now ? new Date(f.now).getTime() : Date.now()
  return Number.isFinite(due) && now >= due
}

const toReturn = (f: PaymentEmailFacts) => Math.max(0, f.received - f.refunded)

interface Body {
  heading: string
  paragraphs: EmailParagraph[]
  rows: [string, string][]
  placement?: string[]
  link?: { href: string; label: string }
}

type Labels = Record<
  | 'reference'
  | 'page'
  | 'listing'
  | 'released'
  | 'price'
  | 'downpayment'
  | 'received'
  | 'stillToPay'
  | 'payNow'
  | 'payBy'
  | 'toReturn'
  | 'returned'
  | 'endsOn'
  | 'apply'
  | 'payment'
  | 'totalPaid'
  | 'unpaid',
  string
>

const LABELS: Record<EmailLocale, Labels> = {
  en: {
    reference: 'Reference',
    page: 'Page number',
    listing: 'Listing number',
    released: 'released',
    price: 'Price for one year',
    downpayment: 'Down payment',
    received: 'Received',
    stillToPay: 'Still to pay',
    payNow: 'To pay now',
    payBy: 'Pay by',
    toReturn: 'To be returned',
    returned: 'Returned',
    endsOn: 'Listed until',
    apply: 'Submit a new application',
    payment: 'Full payment',
    totalPaid: 'Total paid',
    unpaid: 'Unpaid at expiry',
  },
  ar: {
    reference: 'المرجع',
    page: 'رقم الصفحة',
    listing: 'رقم الإعلان',
    released: 'تم تحريره',
    price: 'السعر لسنة واحدة',
    downpayment: 'الدفعة الأولى',
    received: 'المبلغ المستلم',
    stillToPay: 'المتبقي للدفع',
    payNow: 'المطلوب دفعه الآن',
    payBy: 'آخر موعد للدفع',
    toReturn: 'المبلغ الذي سيُعاد',
    returned: 'المبلغ المُعاد',
    endsOn: 'مُدرج حتى',
    apply: 'أرسل طلباً جديداً',
    payment: 'المبلغ الكامل',
    totalPaid: 'إجمالي المدفوع',
    unpaid: 'غير مدفوع عند انتهاء المهلة',
  },
}

/**
 * With a layout (PRD v7) the number is the listing number: a page holds up to
 * four listings and the page itself is in the layout line. Older listings keep
 * "page number", the wording their owners agreed to.
 */
export function numberWord(f: PaymentEmailFacts, locale: EmailLocale, capital = false): string {
  // Several places: they are kept or released together, as one reservation.
  if (manyPlaces(f)) {
    if (locale === 'ar') return 'الحجز'
    return capital ? 'Reservation' : 'reservation'
  }
  if (locale === 'ar') return f.layout ? 'رقم الإعلان' : 'رقم الصفحة'
  const word = f.layout ? 'listing number' : 'page number'
  return capital ? word[0]!.toUpperCase() + word.slice(1) : word
}

function pageRow(f: PaymentEmailFacts, l: Labels, released = false): [string, string][] {
  if (f.pageNumber === null) return []
  const label = f.layout ? l.listing : l.page
  return [[label, released ? `${f.pageNumber} (${l.released})` : String(f.pageNumber)]]
}

/**
 * The page in Arabic, from the English text core's slotLabel writes into the
 * terms. Anything else (a label written another way) is shown as it is.
 */
function pageText(page: string, locale: EmailLocale): string {
  if (locale !== 'ar') return page
  const spread = /^Pages (\d+)-(\d+)$/.exec(page)
  if (spread) return `الصفحتان ${spread[1]}-${spread[2]}`
  const single = /^Page (\d+)(?:, position (\d+))?$/.exec(page)
  if (single) return single[2] ? `الصفحة ${single[1]}، الموقع ${single[2]}` : `الصفحة ${single[1]}`
  return page
}

/**
 * "Layout: Full page · Issue: Summer · Page 62, position 3 · No. 12", built
 * from facts, for E1, E3 and E8 (PRD v7 §6). Nothing when the listing has no
 * layout (made before layouts).
 */
export function layoutLine(f: PaymentEmailFacts, locale: EmailLocale): string[] {
  const ar = locale === 'ar'
  if (manyPlaces(f)) {
    return (f.places ?? []).map((place, i) =>
      [
        ar ? `المكان ${i + 1}` : `Place ${i + 1}`,
        ...(place.issue ? [ar ? `العدد: ${place.issue}` : `Issue: ${place.issue}`] : []),
        ...(place.layout ? [ar ? `التصميم: ${place.layout}` : `Layout: ${place.layout}`] : []),
        ...(place.page ? [pageText(place.page, locale)] : []),
        ...(place.number !== null ? [ar ? `رقم ${place.number}` : `No. ${place.number}`] : []),
      ].join(' · '),
    )
  }
  if (!f.layout) return []
  const parts = [
    ar ? `التصميم: ${f.layout}` : `Layout: ${f.layout}`,
    ...(f.issue ? [ar ? `العدد: ${f.issue}` : `Issue: ${f.issue}`] : []),
    ...(f.page ? [pageText(f.page, locale)] : []),
    ...(f.pageNumber !== null ? [ar ? `رقم ${f.pageNumber}` : `No. ${f.pageNumber}`] : []),
  ]
  return [parts.join(' · ')]
}

const applyLink = (f: PaymentEmailFacts, l: Labels) => ({
  // English is the unprefixed address (localePrefix: as-needed).
  href: `${f.origin}${f.locale === 'ar' ? '/ar' : ''}/magazine-places`,
  label: l.apply,
})

/** The website-only form's own page (7 December 2026). */
const websiteApplyLink = (f: PaymentEmailFacts, l: Labels) => ({
  href: `${f.origin}${f.locale === 'ar' ? '/ar' : ''}/website-listing`,
  label: l.apply,
})

/*
 * How to pay Vardenia, in the owner's own choice (28 November 2026). Whish is
 * the default and reads exactly as before; cash is paid at the office.
 */
const isCash = (f: PaymentEmailFacts) => f.paysBy === 'cash'

const payTo = (f: PaymentEmailFacts, locale: EmailLocale) =>
  f.paysBy === 'either'
    ? locale === 'ar'
      ? 'عبر تطبيق Whish (افتح Vardenia) أو نقدًا في مكتبنا'
      : 'in the Whish app (open Vardenia) or in cash at our office'
    : isCash(f)
      ? locale === 'ar'
        ? 'نقدًا في مكتبنا'
        : 'in cash at our office'
      : locale === 'ar'
        ? 'عبر تطبيق Whish (افتح Vardenia)'
        : 'in the Whish app (open Vardenia)'

/**
 * How to pay, the same in every email that asks for money (2 December 2026):
 * in the Whish app, the phone number from the form and the reference in the
 * Note field (the reference, if they can: it helps find the payment); in cash, the reference brought along.
 */
const referenceNote = (f: PaymentEmailFacts, locale: EmailLocale) =>
  f.paysBy === 'either'
    ? locale === 'ar'
      ? ` عبر Whish: أدخل في التطبيق رقم الهاتف الذي كتبته في النموذج، واكتب مرجعك ${f.reference} في خانة الملاحظة إن أمكن. نقدًا: أحضر مرجعك معك.`
      : ` By Whish: in the app, enter the phone number you gave in the form, and write your reference ${f.reference} in the Note field if you can. In cash: bring your reference with you.`
    : isCash(f)
      ? locale === 'ar'
        ? ` أحضر مرجعك ${f.reference} معك.`
        : ` Bring your reference ${f.reference} with you.`
      : locale === 'ar'
        ? ` أدخل في التطبيق رقم الهاتف الذي كتبته في النموذج، واكتب مرجعك ${f.reference} في خانة الملاحظة إن أمكن.`
        : ` In the app, enter the phone number you gave in the form, and write your reference ${f.reference} in the Note field if you can.`

/** Where a returned downpayment goes. `paidFrom`: the wording of the sentence it sits in. */
const refundTo = (f: PaymentEmailFacts, locale: EmailLocale, paidFrom: 'it was' | 'you') =>
  (f.refundBy ? f.refundBy === 'cash' : isCash(f))
    ? locale === 'ar'
      ? 'نقدًا في مكتبنا'
      : 'in cash at our office'
    : locale === 'ar'
      ? paidFrom === 'it was'
        ? 'عبر Whish إلى الرقم الذي دُفعت منه'
        : 'عبر Whish إلى الرقم الذي دفعت منه'
      : `by Whish to the number ${paidFrom === 'it was' ? 'it was paid from' : 'you paid from'}`

/**
 * The refund-sent emails (45, 59) name no method since 14 December 2026
 * (revised email wording): staff record how it was refunded.
 */
const REFUNDED_VIA = { en: 'via the recorded refund method', ar: 'عبر طريقة الاسترداد المسجّلة' }

/**
 * The other way to pay the downpayment (2 December 2026): the owner's choice
 * comes first, but an owner who chose cash and cannot come, or chose Whish
 * and prefers cash, may switch without asking. Nothing for the rest of the
 * price, whose wording already offers both.
 */
const otherWay = (f: PaymentEmailFacts, locale: EmailLocale): EmailParagraph[] =>
  f.paysBy === 'either'
    ? []
    : isCash(f)
      ? [
          locale === 'ar'
            ? `لا تستطيع المجيء إلى المكتب؟ يمكنك أيضاً الدفع عبر تطبيق Whish: افتح Vardenia وأدخل رقم الهاتف الذي كتبته في النموذج، واكتب مرجعك ${f.reference} في خانة الملاحظة إن أمكن.`
            : `Can't come to the office? You can also pay in the Whish app: open Vardenia, enter the phone number you gave in the form, and write your reference ${f.reference} in the Note field if you can.`,
        ]
      : [
          locale === 'ar'
            ? `تفضّل الدفع نقداً؟ يمكنك أيضاً الدفع في مكتبنا، وأحضر مرجعك ${f.reference} معك.`
            : `Prefer cash? You can also pay at our office; bring your reference ${f.reference} with you.`,
        ]

/** The rest of the price can be paid by Whish or in cash, whatever the downpayment was. */
const forTheRest = (f: PaymentEmailFacts): PaymentEmailFacts => ({ ...f, paysBy: 'either' })

function deadlineHighlight(dueAt: string | null, locale: EmailLocale): EmailHighlight | undefined {
  const date = emailDate(dueAt, locale)
  if (!dueAt || !date) return undefined

  const ar = locale === 'ar'
  const time = new Date(dueAt).toLocaleTimeString(ar ? 'ar-LB-u-nu-latn' : 'en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: EMAIL_TIME_ZONE,
  })
  return {
    label: LABELS[locale].payBy,
    value: date,
    note: ar ? `${time} بتوقيت بيروت` : `${time} Beirut time`,
  }
}

/**
 * "Price for one year", or for the term in the Settings ("Price for 6
 * months"), so the label follows the term instead of always saying a year.
 */
function priceLabel(f: PaymentEmailFacts, locale: EmailLocale): string {
  const n = f.termMonths
  if (!n || n === 12) return LABELS[locale].price
  if (locale === 'ar') {
    const months = n === 1 ? 'شهر واحد' : n === 2 ? 'شهرين' : n <= 10 ? `${n} أشهر` : `${n} شهرًا`
    return `السعر لمدة ${months}`
  }
  return n % 12 === 0
    ? `Price for ${n / 12} years`
    : `Price for ${n} ${n === 1 ? 'month' : 'months'}`
}

/**
 * The sentences E1 adds when photos are missing, and the body of the "Add
 * your photos" email staff resend (lib/place-photo-later). One wording, so
 * both say the same.
 */
export function photoLinkParagraphs(f: { locale: EmailLocale; expiresAt: string }): string[] {
  const until = emailDate(f.expiresAt, f.locale)
  return f.locale === 'ar'
    ? [
        `أضف شعارك وصورتك الرئيسية من هاتفك عبر الرابط أدناه. يعمل الرابط حتى ${until}.`,
        'بعد ذلك، يمكننا إرسال رابط جديد لك، أو يتصل بك فريقنا: ترسل لنا الصور، ونضيفها ونراجعها معك قبل أي طباعة أو نشر.',
      ]
    : [
        `Add your logo and main photo from your phone with the link below. It works until ${until}.`,
        'After that, we can send you a new link, or our team will call you: you can send us the photos, and we’ll add them and check them with you before anything is printed or published.',
      ]
}

export const photoLinkAction = (f: { locale: EmailLocale; url: string }) => ({
  href: f.url,
  label: f.locale === 'ar' ? 'أضف صورك' : 'Add your photos',
})

/** E1 combines the first payment request and the magazine reservation details. */
function downpaymentEmail(f: PaymentEmailFacts): PlaceSubmissionEmail {
  const locale = f.locale === 'ar' ? 'ar' : 'en'
  const ar = locale === 'ar'
  const l = LABELS[locale]
  const deadline = deadlineHighlight(f.downpaymentDueAt, locale)
  const rest = amount(f.price - f.downpaymentAmount, f.currency)
  const cash = isCash(f)
  const placement = layoutLine(f, locale)
  const sameName = oneLine(f.businessName) === oneLine(f.ownerName)
  const reserved =
    f.pageNumber === null
      ? ''
      : ar
        ? ` ${numberWord(f, locale)} ${f.pageNumber} محجوز لك.`
        : ` ${numberWord(f, locale, true)} ${f.pageNumber} is reserved for you.`

  const instructions = ar
    ? `ادفع الدفعة الأولى ${payTo(f, locale)}.${referenceNote(f, locale)}`
    : `Pay ${payTo(f, locale)}.${referenceNote(f, locale)}`

  const content = renderMagazineEmail({
    locale,
    origin: f.origin,
    heading: ar ? 'حجزك في المجلة' : 'Your magazine reservation',
    intro: [
      magazineGreeting(f.ownerName, locale),
      ar
        ? `استلمنا طلب${sameName ? 'ك' : ` إدراج ${f.businessName}`} في مجلة فارديينيا.${reserved}`
        : `We received ${sameName ? 'your magazine submission' : `the magazine submission for ${f.businessName}`}.${reserved}`,
    ],
    highlights: [
      { label: l.downpayment, value: amount(f.downpaymentAmount, f.currency), amount: true },
      ...(deadline ? [deadline] : []),
    ],
    paragraphs: [
      instructions,
      ...otherWay(f, locale),
      ...(cash
        ? [
            ar
              ? 'دفعت الدفعة الأولى في الكشك؟ سنراجع طلبك.'
              : 'Paid at the kiosk? We’ll review your submission.',
          ]
        : []),
      // Last, just above its button.
      ...(f.photoLink ? photoLinkParagraphs({ locale, expiresAt: f.photoLink.expiresAt }) : []),
    ],
    details: {
      heading: reservationDetailsHeading(locale),
      placement,
      rows: [
        [l.reference, f.reference],
        ...(placement.length ? [] : pageRow(f, l)),
        [priceLabel(f, locale), amount(f.price, f.currency)],
      ],
    },
    followup: {
      heading: ar ? 'ماذا يحدث بعد الدفع؟' : 'What happens after payment',
      paragraphs: ar
        ? [
            `نراجع طلبك بعد استلام الدفعة الأولى. في حال القبول، تدفع المبلغ المتبقي (${leftToRight(rest)}) خلال ${arabicDays(f.balanceDeadlineDays)} من القبول. وإذا تعذّر قبول الطلب، نعيد إليك الدفعة الأولى. وإذا لم يُدفع المبلغ المتبقي في الوقت المحدد، يُحتفظ بالدفعة الأولى وفق الشروط.`,
            ...(deadline
              ? [`إذا لم تصلنا الدفعة الأولى بحلول الموعد، يُحرَّر ${numberWord(f, locale)}.`]
              : []),
          ]
        : [
            `We review your submission once we receive the down payment. If accepted, you pay the remaining ${rest} within ${f.balanceDeadlineDays} days of acceptance. If we decline your submission, we refund your initial payment. If the balance is not paid on time, the initial payment is retained under the terms.`,
            ...(deadline
              ? [
                  `If we don’t receive the down payment by the deadline, the ${numberWord(f, locale)} is released.`,
                ]
              : []),
          ],
    },
    // Sent without a photo ("I'll add photos later"): the link to add them.
    ...(f.photoLink ? { action: photoLinkAction({ locale, url: f.photoLink.url }) } : {}),
  })

  return {
    ...content,
    subject: oneLine(
      ar ? `ادفع الدفعة الأولى لـ ${f.businessName}` : `Pay the down payment for ${f.businessName}`,
    ),
  }
}

/** "Issue · Layout · Page 62, position 3 · No. 12", one place of a change. */
function placeParts(place: EmailPlace, locale: EmailLocale): string {
  const ar = locale === 'ar'
  return [
    ...(place.issue ? [ar ? `العدد: ${place.issue}` : `Issue: ${place.issue}`] : []),
    ...(place.layout ? [ar ? `التصميم: ${place.layout}` : `Layout: ${place.layout}`] : []),
    ...(place.page ? [pageText(place.page, locale)] : []),
    ...(place.number !== null ? [ar ? `رقم ${place.number}` : `No. ${place.number}`] : []),
  ].join(' · ')
}

/** One line of what staff changed: removed, added or moved. */
function changeLine(change: PlaceChangeFact, locale: EmailLocale): string {
  const ar = locale === 'ar'
  const there = placeParts(change.place, locale)
  if (change.kind === 'removed') return `${ar ? 'تمت إزالة' : 'Removed'}: ${there}`
  if (change.kind === 'added') return `${ar ? 'تمت إضافة' : 'Added'}: ${there}`
  const from = change.from ? placeParts(change.from, locale) : ''
  return ar ? `تم نقل ${from} إلى ${there}` : `Moved: ${from} → ${there}`
}

type Copy = (f: PaymentEmailFacts) => { subject: string } & Body

const EN: Record<Exclude<PaymentEvent, 'E1'>, Copy> = {
  E1c: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: `Reminder: the down payment for ${oneLine(f.businessName)}`,
      heading: 'A reminder about your down payment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have not received the down payment of ${amount(f.downpaymentAmount, f.currency)} for ${f.businessName} yet. Pay it ${payTo(f, 'en')} by ${due || 'the deadline'}, or the ${numberWord(f, 'en')} will be released.${referenceNote(f, 'en')}`,
        ...otherWay(f, 'en'),
        'Already paid? Thank you.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E2: (f) => {
    const l = LABELS.en
    return {
      subject: 'We received your down payment',
      heading: 'Down payment received',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We received your down payment of ${amount(f.received, f.currency)} for ${f.businessName}. Thank you.`,
        'We are now reviewing your business and will get back to you. If we accept it, we will tell you how to pay the rest.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'en'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(f.stillToPay, f.currency)],
      ],
    }
  },
  E3: (given) => {
    const f = forTheRest(given)
    const l = LABELS.en
    const due = emailDate(f.balanceDueAt, 'en')
    return {
      subject: `${oneLine(f.businessName)} is accepted: pay the rest`,
      heading: 'Your listing is approved',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `Good news: we accepted ${f.businessName} for Vardenia.`,
        `Pay the rest, ${amount(f.stillToPay, f.currency)}, ${payTo(f, 'en')} ${withinDays(f.balanceDeadlineDays, 'en')}${due ? `, by ${due}` : ''}.${referenceNote(f, 'en')}`,
        `If the balance is not paid by ${due || 'the deadline'}, the application ends, the ${numberWord(f, 'en')} is released and the initial payment is retained under the terms.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'en'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E3paid: (f) => ({
    subject: `${oneLine(f.businessName)} is accepted`,
    heading: 'Your listing is approved',
    paragraphs: [
      magazineGreeting(f.ownerName, 'en'),
      `Good news: we accepted ${f.businessName} for Vardenia.`,
      `The ${amount(f.received, f.currency)} you paid covers the full price: there is nothing more to pay. We will let you know when your page is published.`,
    ],
    rows: [
      [LABELS.en.reference, f.reference],
      ...pageRow(f, LABELS.en),
      [LABELS.en.received, amount(f.received, f.currency)],
    ],
  }),
  E4: (given) => {
    const f = forTheRest(given)
    const l = LABELS.en
    const due = emailDate(f.balanceDueAt, 'en')
    return {
      subject: `Reminder: the rest for ${oneLine(f.businessName)} is due on ${due}`,
      heading: 'A reminder about the rest of the price',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `The rest of the price for ${f.businessName}, ${amount(f.stillToPay, f.currency)}, is due on ${due}. Pay it ${payTo(f, 'en')}.${referenceNote(f, 'en')}`,
        `If it is not received by then, the application ends and the ${numberWord(f, 'en')} is released.`,
        'Already paid? Thank you.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E5: (f) => {
    const l = LABELS.en
    return {
      subject: 'About your Vardenia application',
      heading: 'An update on your listing application',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        'Thank you for submitting your application. We are sorry, but we did not accept it this time.',
        ...(f.sharedReason ? [`The reason: ${f.sharedReason}`] : []),
        `We will refund ${amount(toReturn(f), f.currency)} and contact you with the refund arrangements.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.toReturn, amount(toReturn(f), f.currency)],
      ],
    }
  },
  // The downpayment went back (1 December 2026): sent each time staff record
  // "Refund sent", and the one to resend once it is all returned (E5 then
  // reads $0 to return). Says the total returned and anything still to come.
  E11: (f) => {
    const l = LABELS.en
    const left = toReturn(f)
    return {
      subject: 'Your down payment has been returned',
      heading: 'We returned your down payment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have refunded ${amount(f.refunded, f.currency)} for ${f.businessName} ${REFUNDED_VIA.en}.`,
        ...(left > 0 ? [`The remaining ${amount(left, f.currency)} will follow soon.`] : []),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.returned, amount(f.refunded, f.currency)],
        ...(left > 0 ? ([[l.toReturn, amount(left, f.currency)]] as [string, string][]) : []),
      ],
    }
  },
  E6: (f) => {
    const l = LABELS.en
    const due = emailDate(f.balanceDueAt, 'en')
    return {
      subject: 'Your Vardenia application has ended',
      heading: balanceDeadlinePassed(f)
        ? 'Your remaining payment deadline has passed'
        : 'Your application has ended',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        balanceDeadlinePassed(f)
          ? `The deadline to pay the rest for ${f.businessName} was ${due}, and we did not receive it. Your application has ended and the ${numberWord(f, 'en')} is released.`
          : `We did not receive the rest of the price for ${f.businessName}. Your application has ended and the ${numberWord(f, 'en')} is released.`,
        ...(f.received > 0
          ? [
              `As set out in the terms, the ${amount(f.received, f.currency)} received is not returned.`,
            ]
          : []),
        'To appear in Vardenia, please submit a new application.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.received, amount(f.received, f.currency)],
        [l.unpaid, amount(f.stillToPay, f.currency)],
      ],
      link: applyLink(f, l),
    }
  },
  E7: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: 'The time to pay the down payment is over',
      heading: 'The time to pay the down payment is over',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We did not receive the down payment for ${f.businessName}${due ? ` by ${due}` : ' in time'}, so the ${numberWord(f, 'en')} has been released.`,
        'To appear in Vardenia, please submit a new application.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
      ],
      link: applyLink(f, l),
    }
  },
  E8: (f) => {
    const l = LABELS.en
    const ends = emailDate(f.contractEndsAt, 'en')
    return {
      subject: `${oneLine(f.businessName)} is now on Vardenia`,
      heading: 'Congratulations',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `${f.businessName} is now published on Vardenia. Thank you for joining us.`,
        ...(ends ? [`Your listing runs until ${ends}.`] : []),
        'If this is your first listing with us, a separate email lets you set the password of your partner account.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.received, amount(f.received, f.currency)],
        ...(ends ? ([[l.endsOn, ends]] as [string, string][]) : []),
      ],
    }
  },
  E9: (f) => {
    const l = LABELS.en
    // The rest is due once accepted; before that, the downpayment.
    const rest = Boolean(f.balanceDueAt)
    const g = rest ? forTheRest(f) : f
    const due = rest ? emailDate(f.balanceDueAt, 'en') : emailDueTime(f.downpaymentDueAt, 'en')
    const what = rest
      ? `the rest of the price, ${amount(f.stillToPay, f.currency)},`
      : `the down payment of ${amount(f.downpaymentAmount, f.currency)}`
    return {
      subject: `New deadline for ${oneLine(f.businessName)}: ${due}`,
      heading: 'Your deadline has been extended',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have extended the deadline to pay ${what} for ${f.businessName}. The new date is ${due}.`,
        `Pay it ${payTo(g, 'en')} by ${due || 'the new deadline'}.${referenceNote(g, 'en')}`,
        ...otherWay(g, 'en'),
        'This date replaces the one in our earlier emails.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        rest
          ? [l.payNow, amount(f.stillToPay, f.currency)]
          : [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E10: (f) => {
    const l = LABELS.en
    return {
      subject: `Payment received: ${oneLine(f.businessName)} is fully paid`,
      heading: 'Your payment is complete',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We received the rest of the price for ${f.businessName}. Your place is fully paid (${amount(f.received, f.currency)} in total).`,
        'We are preparing your page. You will get another email as soon as it is published.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'en'), amount(f.price, f.currency)],
        [l.totalPaid, amount(f.received, f.currency)],
        [l.stillToPay, amount(0, f.currency)],
      ],
    }
  },
  E12: (f) => {
    const l = LABELS.en
    const state = f.formState ?? 'pending'
    const g = forTheRest(f)
    const due =
      state === 'awaiting_downpayment'
        ? emailDueTime(f.downpaymentDueAt, 'en')
        : emailDate(f.balanceDueAt, 'en')
    const next =
      state === 'awaiting_downpayment'
        ? [
            `Your down payment is now ${amount(f.downpaymentAmount, f.currency)}. Pay it ${payTo(f, 'en')}${due ? ` by ${due}` : ''}.${referenceNote(f, 'en')}`,
            ...otherWay(f, 'en'),
          ]
        : state === 'accepted'
          ? [
              `Please pay the rest, ${amount(f.stillToPay, f.currency)}, ${payTo(g, 'en')}${due ? ` by ${due}` : ''}.${referenceNote(g, 'en')}`,
              ...otherWay(g, 'en'),
            ]
          : f.stillToPay > 0
            ? [
                `We are reviewing your submission. Once it is accepted, you pay the rest (${amount(f.stillToPay, f.currency)}) ${withinDays(f.balanceDeadlineDays, 'en')} of acceptance.`,
              ]
            : ['There is nothing more to pay: your places are fully paid.']
    return {
      subject: `Your magazine places were updated: ${oneLine(f.businessName)}`,
      heading: 'Your magazine places were updated',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `As we discussed, we updated your reservation for ${f.businessName}.`,
        ...(f.placeChanges ?? []).map((change) => changeLine(change, 'en')),
        ...next,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'en'), amount(f.price, f.currency)],
        ...(f.received > 0
          ? ([[l.received, amount(f.received, f.currency)]] as [string, string][])
          : []),
        state === 'awaiting_downpayment'
          ? [l.downpayment, amount(f.downpaymentAmount, f.currency)]
          : state === 'accepted'
            ? [l.payNow, amount(f.stillToPay, f.currency)]
            : [l.stillToPay, amount(f.stillToPay, f.currency)],
        [l.payBy, state === 'awaiting_downpayment' || state === 'accepted' ? due : ''],
      ],
    }
  },
}

const AR: Record<Exclude<PaymentEvent, 'E1'>, Copy> = {
  E1c: (f) => {
    const l = LABELS.ar
    const due = emailDueTime(f.downpaymentDueAt, 'ar')
    return {
      subject: `تذكير: الدفعة الأولى لـ ${oneLine(f.businessName)}`,
      heading: 'تذكير بالدفعة الأولى',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `لم تصلنا بعد الدفعة الأولى وقدرها ${arabicAmount(f.downpaymentAmount, f.currency)} لـ ${f.businessName}. ادفعها ${payTo(f, 'ar')} بحلول ${due || 'الموعد المحدد'}، وإلا يُحرَّر ${numberWord(f, 'ar')}.${referenceNote(f, 'ar')}`,
        ...otherWay(f, 'ar'),
        'دفعت؟ شكراً لك.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E2: (f) => {
    const l = LABELS.ar
    return {
      subject: 'وصلتنا دفعتك الأولى',
      heading: 'تم استلام الدفعة الأولى',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `وصلتنا دفعتك الأولى وقدرها ${arabicAmount(f.received, f.currency)} لـ ${f.businessName}. شكراً لك.`,
        'نراجع الآن مكانك وسنعاود التواصل معك. إذا قبلناه نخبرك كيف تدفع المبلغ المتبقي.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'ar'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(f.stillToPay, f.currency)],
      ],
    }
  },
  E3: (given) => {
    const f = forTheRest(given)
    const l = LABELS.ar
    const due = emailDate(f.balanceDueAt, 'ar')
    return {
      subject: `تم قبول ${oneLine(f.businessName)}: ادفع المبلغ المتبقي`,
      heading: 'تمت الموافقة على إعلانك',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `خبر سار: قبلنا ${f.businessName} في فارديينيا.`,
        `ادفع المبلغ المتبقي وقدره ${arabicAmount(f.stillToPay, f.currency)} ${payTo(f, 'ar')} ${withinDays(f.balanceDeadlineDays, 'ar')}${due ? `، بحلول ${due}` : ''}.${referenceNote(f, 'ar')}`,
        `إذا لم يُدفع المبلغ المتبقي بحلول ${due || 'الموعد المحدد'} ينتهي الطلب ويُحرَّر ${numberWord(f, 'ar')} ويُحتفظ بالدفعة الأولى وفق الشروط.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'ar'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E3paid: (f) => ({
    subject: `تم قبول ${oneLine(f.businessName)}`,
    heading: 'تمت الموافقة على إعلانك',
    paragraphs: [
      magazineGreeting(f.ownerName, 'ar'),
      `خبر سار: قبلنا ${f.businessName} في فارديينيا.`,
      `المبلغ الذي دفعته (${arabicAmount(f.received, f.currency)}) يغطي السعر كاملاً: لا يتبقى عليك شيء. سنخبرك عند نشر صفحتك.`,
    ],
    rows: [
      [LABELS.ar.reference, f.reference],
      ...pageRow(f, LABELS.ar),
      [LABELS.ar.received, amount(f.received, f.currency)],
    ],
  }),
  E4: (given) => {
    const f = forTheRest(given)
    const l = LABELS.ar
    const due = emailDate(f.balanceDueAt, 'ar')
    return {
      subject: `تذكير: المبلغ المتبقي لـ ${oneLine(f.businessName)} مستحق في ${due}`,
      heading: 'تذكير بالمبلغ المتبقي',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `المبلغ المتبقي لـ ${f.businessName}، وقدره ${arabicAmount(f.stillToPay, f.currency)}، مستحق في ${due}. ادفعه ${payTo(f, 'ar')}.${referenceNote(f, 'ar')}`,
        `إذا لم يصلنا قبل ذلك ينتهي الطلب ويُحرَّر ${numberWord(f, 'ar')}.`,
        'دفعت؟ شكراً لك.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E5: (f) => {
    const l = LABELS.ar
    return {
      subject: 'بخصوص طلبك في فارديينيا',
      heading: 'مستجدات بشأن طلب إدراجك',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        'شكراً لتقديم طلبك. نأسف، لم نقبله هذه المرة.',
        ...(f.sharedReason ? [`السبب: ${f.sharedReason}`] : []),
        `سنعيد إليك ${arabicAmount(toReturn(f), f.currency)} ونتواصل معك بشأن ترتيبات الاسترداد.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.toReturn, amount(toReturn(f), f.currency)],
      ],
    }
  },
  E11: (f) => {
    const l = LABELS.ar
    const left = toReturn(f)
    return {
      subject: 'أعدنا إليك الدفعة الأولى',
      heading: 'أعدنا إليك الدفعة الأولى',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `أعدنا إليك ${arabicAmount(f.refunded, f.currency)} عن ${f.businessName} ${REFUNDED_VIA.ar}.`,
        ...(left > 0 ? [`وسنعيد المبلغ المتبقي ${arabicAmount(left, f.currency)} قريباً.`] : []),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.returned, amount(f.refunded, f.currency)],
        ...(left > 0 ? ([[l.toReturn, amount(left, f.currency)]] as [string, string][]) : []),
      ],
    }
  },
  E6: (f) => {
    const l = LABELS.ar
    const due = emailDate(f.balanceDueAt, 'ar')
    return {
      subject: 'انتهى طلبك في فارديينيا',
      heading: balanceDeadlinePassed(f) ? 'انتهت مهلة دفع المبلغ المتبقي' : 'انتهى طلبك',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        balanceDeadlinePassed(f)
          ? `انتهت مهلة دفع المبلغ المتبقي لـ ${f.businessName} في ${due} ولم يصلنا. انتهى طلبك وتم تحرير ${numberWord(f, 'ar')}.`
          : `لم يصلنا المبلغ المتبقي لـ ${f.businessName}. انتهى طلبك وتم تحرير ${numberWord(f, 'ar')}.`,
        ...(f.received > 0
          ? [`وفقاً للشروط، لا يُعاد المبلغ المستلم وقدره ${arabicAmount(f.received, f.currency)}.`]
          : []),
        'لتظهر في فارديينيا، يرجى تقديم طلب جديد.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.received, amount(f.received, f.currency)],
        [l.unpaid, amount(f.stillToPay, f.currency)],
      ],
      link: applyLink(f, l),
    }
  },
  E7: (f) => {
    const l = LABELS.ar
    const due = emailDueTime(f.downpaymentDueAt, 'ar')
    return {
      subject: 'انتهت مهلة دفع الدفعة الأولى',
      heading: 'انتهت مهلة دفع الدفعة الأولى',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `لم تصلنا الدفعة الأولى لـ ${f.businessName}${due ? ` قبل ${due}` : ' في الوقت المحدد'}، لذلك تم تحرير ${numberWord(f, 'ar')}.`,
        'لتظهر في فارديينيا، يرجى تقديم طلب جديد.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
      ],
      link: applyLink(f, l),
    }
  },
  E8: (f) => {
    const l = LABELS.ar
    const ends = emailDate(f.contractEndsAt, 'ar')
    return {
      subject: `${oneLine(f.businessName)} أصبح على فارديينيا`,
      heading: 'مبروك',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `تم نشر ${f.businessName} على فارديينيا. شكراً لانضمامك إلينا.`,
        ...(ends ? [`يبقى مكانك مُدرجاً حتى ${ends}.`] : []),
        'إذا كان هذا أول مكان لك معنا، تصلك رسالة منفصلة لتعيين كلمة مرور حساب الشريك.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.received, amount(f.received, f.currency)],
        ...(ends ? ([[l.endsOn, ends]] as [string, string][]) : []),
      ],
    }
  },
  E9: (f) => {
    const l = LABELS.ar
    const rest = Boolean(f.balanceDueAt)
    const g = rest ? forTheRest(f) : f
    const due = rest ? emailDate(f.balanceDueAt, 'ar') : emailDueTime(f.downpaymentDueAt, 'ar')
    const what = rest
      ? `المبلغ المتبقي وقدره ${arabicAmount(f.stillToPay, f.currency)}`
      : `الدفعة الأولى وقدرها ${arabicAmount(f.downpaymentAmount, f.currency)}`
    return {
      subject: `موعد جديد لـ ${oneLine(f.businessName)}: ${due}`,
      heading: 'تم تمديد المهلة',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `مدّدنا مهلة دفع ${what} لـ ${f.businessName}. الموعد الجديد هو ${due}.`,
        `ادفعه ${payTo(g, 'ar')} بحلول ${due || 'الموعد الجديد'}.${referenceNote(g, 'ar')}`,
        ...otherWay(g, 'ar'),
        'هذا الموعد يحلّ محلّ الموعد المذكور في رسائلنا السابقة.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        rest
          ? [l.payNow, amount(f.stillToPay, f.currency)]
          : [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E10: (f) => {
    const l = LABELS.ar
    return {
      subject: `تم استلام الدفعة: ${oneLine(f.businessName)} مدفوع بالكامل`,
      heading: 'تم استكمال الدفع',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `استلمنا المبلغ المتبقي لـ ${f.businessName}. مكانك مدفوع بالكامل (${arabicAmount(f.received, f.currency)} إجمالاً).`,
        'نحن نجهّز صفحتك، وستصلك رسالة أخرى فور نشرها.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'ar'), amount(f.price, f.currency)],
        [l.totalPaid, amount(f.received, f.currency)],
        [l.stillToPay, amount(0, f.currency)],
      ],
    }
  },
  E12: (f) => {
    const l = LABELS.ar
    const state = f.formState ?? 'pending'
    const g = forTheRest(f)
    const due =
      state === 'awaiting_downpayment'
        ? emailDueTime(f.downpaymentDueAt, 'ar')
        : emailDate(f.balanceDueAt, 'ar')
    const next =
      state === 'awaiting_downpayment'
        ? [
            `الدفعة الأولى أصبحت ${arabicAmount(f.downpaymentAmount, f.currency)}. ادفعها ${payTo(f, 'ar')}${due ? ` بحلول ${due}` : ''}.${referenceNote(f, 'ar')}`,
            ...otherWay(f, 'ar'),
          ]
        : state === 'accepted'
          ? [
              `يرجى دفع المبلغ المتبقي وقدره ${arabicAmount(f.stillToPay, f.currency)} ${payTo(g, 'ar')}${due ? ` بحلول ${due}` : ''}.${referenceNote(g, 'ar')}`,
              ...otherWay(g, 'ar'),
            ]
          : f.stillToPay > 0
            ? [
                `نراجع طلبك الآن. عند القبول تدفع المبلغ المتبقي (${leftToRight(amount(f.stillToPay, f.currency))}) ${withinDays(f.balanceDeadlineDays, 'ar')} من القبول.`,
              ]
            : ['لا يوجد أي مبلغ آخر للدفع: أماكنك مدفوعة بالكامل.']
    return {
      subject: `تم تحديث أماكنك في المجلة: ${oneLine(f.businessName)}`,
      heading: 'تم تحديث أماكنك في المجلة',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `حدّثنا حجزك لـ ${f.businessName} كما اتفقنا.`,
        ...(f.placeChanges ?? []).map((change) => changeLine(change, 'ar')),
        ...next,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'ar'), amount(f.price, f.currency)],
        ...(f.received > 0
          ? ([[l.received, amount(f.received, f.currency)]] as [string, string][])
          : []),
        state === 'awaiting_downpayment'
          ? [l.downpayment, amount(f.downpaymentAmount, f.currency)]
          : state === 'accepted'
            ? [l.payNow, amount(f.stillToPay, f.currency)]
            : [l.stillToPay, amount(f.stillToPay, f.currency)],
        [l.payBy, state === 'awaiting_downpayment' || state === 'accepted' ? due : ''],
      ],
    }
  },
}

/*
 * The website-only form (7 December 2026): one payment of the full price,
 * then the review. The engine calls that payment the downpayment (it covers
 * the price, so accepting makes it fully paid at once), but the owner is
 * never told about a downpayment, a rest or a page number. Only the events a
 * website form can reach have their own copy: E1, E1c, E2, E3paid, E7, E9 and
 * E11. E5 (not accepted) and E8 (published) read the same for both forms;
 * E3, E4, E6, E10 and E12 are about the rest or the magazine places, which a
 * website form never has.
 */

const listingDetailsHeading = (locale: EmailLocale) =>
  locale === 'ar' ? 'تفاصيل الإدراج' : 'Listing details'

/** E1 for the website form: pay the full price, then we review. */
function websitePaymentEmail(f: PaymentEmailFacts): PlaceSubmissionEmail {
  const locale = f.locale === 'ar' ? 'ar' : 'en'
  const ar = locale === 'ar'
  const l = LABELS[locale]
  const deadline = deadlineHighlight(f.downpaymentDueAt, locale)
  const cash = isCash(f)
  const sameName = oneLine(f.businessName) === oneLine(f.ownerName)

  const content = renderMagazineEmail({
    locale,
    origin: f.origin,
    heading: f.branch
      ? ar
        ? 'فرعك الإضافي على فاردينيا'
        : 'Your extra branch on Vardenia'
      : ar
        ? 'إدراجك على موقع فاردينيا'
        : 'Your Vardenia website listing',
    intro: [
      magazineGreeting(f.ownerName, locale),
      f.branch
        ? ar
          ? `استلمنا طلب الفرع الإضافي ${f.businessName}. استخدمت الفروع المجانية لهذه العلامة، لذا يُدفع هذا الفرع سنوياً.`
          : `We received your extra branch, ${f.businessName}. The free branches of this brand are used, so this one is paid yearly.`
        : ar
          ? `استلمنا طلب${sameName ? 'ك' : ` إدراج ${f.businessName}`} على موقع فاردينيا.`
          : `We received ${sameName ? 'your website listing request' : `the website listing request for ${f.businessName}`}.`,
    ],
    highlights: [
      { label: l.payment, value: amount(f.downpaymentAmount, f.currency), amount: true },
      ...(deadline ? [deadline] : []),
    ],
    paragraphs: [
      ar
        ? `ادفع المبلغ كاملاً ${payTo(f, locale)}.${referenceNote(f, locale)}`
        : `Pay the full amount ${payTo(f, locale)}.${referenceNote(f, locale)}`,
      ...otherWay(f, locale),
      ...(cash
        ? [ar ? 'دفعت في الكشك؟ سنراجع طلبك.' : 'Paid at the kiosk? We’ll review your request.']
        : []),
      ...(f.photoLink ? photoLinkParagraphs({ locale, expiresAt: f.photoLink.expiresAt }) : []),
    ],
    details: {
      heading: listingDetailsHeading(locale),
      rows: [
        [l.reference, f.reference],
        [priceLabel(f, locale), amount(f.price, f.currency)],
      ],
    },
    followup: {
      heading: ar ? 'ماذا يحدث بعد الدفع؟' : 'What happens after payment',
      paragraphs: ar
        ? [
            `نراجع طلبك بعد استلام المبلغ، ونتواصل معك. وإذا تعذّر قبول الطلب، نعيد إليك المبلغ ${refundTo(f, locale, 'it was')}.`,
            ...(deadline ? ['إذا لم يصلنا المبلغ بحلول الموعد، ينتهي الطلب.'] : []),
          ]
        : [
            `We review your request once we receive the payment, and we will contact you. If we decline it, we return your payment ${refundTo(f, locale, 'it was')}.`,
            ...(deadline
              ? ['If we don’t receive the payment by the deadline, the request ends.']
              : []),
          ],
    },
    ...(f.photoLink ? { action: photoLinkAction({ locale, url: f.photoLink.url }) } : {}),
  })

  return {
    ...content,
    subject: oneLine(
      f.branch
        ? ar
          ? `ادفع مبلغ الفرع الإضافي ${f.businessName}`
          : `Pay for your extra branch, ${f.businessName}`
        : ar
          ? `ادفع مبلغ إدراج ${f.businessName}`
          : `Pay for the website listing of ${f.businessName}`,
    ),
  }
}

type WebsiteEvent = 'E1c' | 'E2' | 'E3paid' | 'E7' | 'E9' | 'E11'

const WEBSITE_EN: Record<WebsiteEvent, Copy> = {
  E1c: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: `Reminder: the payment for ${oneLine(f.businessName)}`,
      heading: 'A reminder about your payment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have not received the payment of ${amount(f.downpaymentAmount, f.currency)} for the website listing of ${f.businessName} yet. Pay it ${payTo(f, 'en')} by ${due || 'the deadline'}, or the request will end.${referenceNote(f, 'en')}`,
        ...otherWay(f, 'en'),
        'Already paid? Thank you.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E2: (f) => ({
    subject: 'We received your payment',
    heading: 'Payment received',
    paragraphs: [
      magazineGreeting(f.ownerName, 'en'),
      `We received your payment of ${amount(f.received, f.currency)} for the website listing of ${f.businessName}. Thank you.`,
      'We are now reviewing your business and will contact you. If we do not accept it, we return your payment.',
    ],
    rows: [
      [LABELS.en.reference, f.reference],
      [priceLabel(f, 'en'), amount(f.price, f.currency)],
      [LABELS.en.received, amount(f.received, f.currency)],
    ],
  }),
  E3paid: (f) => ({
    subject: `${oneLine(f.businessName)} is accepted`,
    heading: 'Your listing is approved',
    paragraphs: [
      magazineGreeting(f.ownerName, 'en'),
      `Good news: we accepted ${f.businessName} for the Vardenia website.`,
      'There is nothing more to pay. We will let you know when your listing is published.',
    ],
    rows: [
      [LABELS.en.reference, f.reference],
      [LABELS.en.received, amount(f.received, f.currency)],
    ],
  }),
  E7: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: 'Your website listing payment deadline has passed',
      heading: 'Your payment deadline has passed',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We did not receive the payment for the website listing of ${f.businessName}${due ? ` by ${due}` : ' in time'}, so the request has ended.`,
        'To appear on Vardenia, please submit a new application.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, amount(f.downpaymentAmount, f.currency)],
      ],
      link: websiteApplyLink(f, l),
    }
  },
  E9: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: `New deadline for ${oneLine(f.businessName)}: ${due}`,
      heading: 'Your deadline has been extended',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have extended the deadline to pay ${amount(f.downpaymentAmount, f.currency)} for the website listing of ${f.businessName}. The new date is ${due}.`,
        `Pay it ${payTo(f, 'en')} by ${due || 'the new deadline'}.${referenceNote(f, 'en')}`,
        ...otherWay(f, 'en'),
        'This date replaces the one in our earlier emails.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E11: (f) => {
    const l = LABELS.en
    const left = toReturn(f)
    return {
      subject: 'Your payment has been returned',
      heading: 'We returned your payment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have refunded ${amount(f.refunded, f.currency)} for ${f.businessName} ${REFUNDED_VIA.en}.`,
        ...(left > 0 ? [`The remaining ${amount(left, f.currency)} will follow soon.`] : []),
      ],
      rows: [
        [l.reference, f.reference],
        [l.returned, amount(f.refunded, f.currency)],
        ...(left > 0 ? ([[l.toReturn, amount(left, f.currency)]] as [string, string][]) : []),
      ],
    }
  },
}

const WEBSITE_AR: Record<WebsiteEvent, Copy> = {
  E1c: (f) => {
    const l = LABELS.ar
    const due = emailDueTime(f.downpaymentDueAt, 'ar')
    return {
      subject: `تذكير: مبلغ إدراج ${oneLine(f.businessName)}`,
      heading: 'تذكير بالدفع',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `لم يصلنا بعد مبلغ ${arabicAmount(f.downpaymentAmount, f.currency)} لإدراج ${f.businessName} على الموقع. ادفعه ${payTo(f, 'ar')} قبل ${due || 'الموعد المحدد'}، وإلا ينتهي الطلب.${referenceNote(f, 'ar')}`,
        ...otherWay(f, 'ar'),
        'دفعت بالفعل؟ شكراً لك.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, arabicAmount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E2: (f) => ({
    subject: 'استلمنا دفعتك',
    heading: 'تم استلام الدفعة',
    paragraphs: [
      magazineGreeting(f.ownerName, 'ar'),
      `استلمنا دفعتك البالغة ${arabicAmount(f.received, f.currency)} لإدراج ${f.businessName} على الموقع. شكراً لك.`,
      'نراجع الآن طلبك وسنتواصل معك. وإذا لم نقبله، نعيد إليك المبلغ.',
    ],
    rows: [
      [LABELS.ar.reference, f.reference],
      [priceLabel(f, 'ar'), arabicAmount(f.price, f.currency)],
      [LABELS.ar.received, arabicAmount(f.received, f.currency)],
    ],
  }),
  E3paid: (f) => ({
    subject: `تم قبول ${oneLine(f.businessName)}`,
    heading: 'تمت الموافقة على إعلانك',
    paragraphs: [
      magazineGreeting(f.ownerName, 'ar'),
      `خبر سار: قبلنا ${f.businessName} على موقع فاردينيا.`,
      'لا يوجد أي مبلغ آخر للدفع. سنخبرك عند نشر إدراجك.',
    ],
    rows: [
      [LABELS.ar.reference, f.reference],
      [LABELS.ar.received, arabicAmount(f.received, f.currency)],
    ],
  }),
  E7: (f) => {
    const l = LABELS.ar
    const due = emailDueTime(f.downpaymentDueAt, 'ar')
    return {
      subject: 'انتهت مهلة دفع مبلغ الإدراج',
      heading: 'انتهت مهلة الدفع',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `لم يصلنا مبلغ إدراج ${f.businessName} على الموقع${due ? ` قبل ${due}` : ' في الوقت المحدد'}، لذلك انتهى الطلب.`,
        'للظهور على فاردينيا، يرجى تقديم طلب جديد.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, arabicAmount(f.downpaymentAmount, f.currency)],
      ],
      link: websiteApplyLink(f, l),
    }
  },
  E9: (f) => {
    const l = LABELS.ar
    const due = emailDueTime(f.downpaymentDueAt, 'ar')
    return {
      subject: `موعد جديد لـ ${oneLine(f.businessName)}: ${due}`,
      heading: 'تم تمديد المهلة',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `مدّدنا مهلة دفع ${arabicAmount(f.downpaymentAmount, f.currency)} لإدراج ${f.businessName} على الموقع. الموعد الجديد هو ${due}.`,
        `ادفعه ${payTo(f, 'ar')} قبل ${due || 'الموعد الجديد'}.${referenceNote(f, 'ar')}`,
        ...otherWay(f, 'ar'),
        'يحلّ هذا الموعد محلّ الموعد المذكور في رسائلنا السابقة.',
      ],
      rows: [
        [l.reference, f.reference],
        [l.payment, arabicAmount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
      ],
    }
  },
  E11: (f) => {
    const l = LABELS.ar
    const left = toReturn(f)
    return {
      subject: 'تمت إعادة دفعتك',
      heading: 'أعدنا إليك دفعتك',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `أعدنا ${arabicAmount(f.refunded, f.currency)} عن ${f.businessName} ${REFUNDED_VIA.ar}.`,
        ...(left > 0 ? [`سيصلك المبلغ المتبقي (${arabicAmount(left, f.currency)}) قريباً.`] : []),
      ],
      rows: [
        [l.reference, f.reference],
        [l.returned, arabicAmount(f.refunded, f.currency)],
        ...(left > 0 ? ([[l.toReturn, arabicAmount(left, f.currency)]] as [string, string][]) : []),
      ],
    }
  },
}

const isWebsiteEvent = (event: PaymentEvent): event is WebsiteEvent =>
  event === 'E1c' ||
  event === 'E2' ||
  event === 'E3paid' ||
  event === 'E7' ||
  event === 'E9' ||
  event === 'E11'

type FollowupEvent = Exclude<PaymentEvent, 'E1'>

const AMOUNT_HIGHLIGHTS: Partial<Record<FollowupEvent, (keyof Labels)[]>> = {
  // `payment`: the website-only form's one payment (7 December 2026).
  E1c: ['downpayment', 'payment'],
  E2: ['received'],
  E3: ['payNow'],
  E3paid: ['received'],
  E4: ['payNow'],
  E5: ['toReturn'],
  E9: ['payNow', 'downpayment', 'payment'],
  E10: ['totalPaid'],
  E12: ['payNow', 'downpayment'],
  // Refund sent: the amount returned, like E5 shows the amount to return.
  E11: ['returned'],
}

function paymentHighlights(
  event: FollowupEvent,
  facts: PaymentEmailFacts,
  rows: Body['rows'],
): EmailHighlight[] {
  const locale = facts.locale === 'ar' ? 'ar' : 'en'
  const labels = LABELS[locale]
  const amountLabels = (AMOUNT_HIGHLIGHTS[event] ?? []).map((key) => labels[key])
  const highlights = rows.flatMap(([label, value]) =>
    amountLabels.includes(label) ? [{ label, value, amount: true }] : [],
  )
  const dueAt =
    event === 'E1c'
      ? facts.downpaymentDueAt
      : event === 'E3' || event === 'E4'
        ? facts.balanceDueAt
        : event === 'E9'
          ? facts.balanceDueAt || facts.downpaymentDueAt
          : event === 'E12'
            ? facts.formState === 'awaiting_downpayment'
              ? facts.downpaymentDueAt
              : facts.formState === 'accepted'
                ? facts.balanceDueAt
                : null
            : null
  const deadline = deadlineHighlight(dueAt, locale)
  return deadline ? [...highlights, deadline] : highlights
}

/** The owner's email for one payment event. */
export function paymentEmail(event: PaymentEvent, facts: PaymentEmailFacts): PlaceSubmissionEmail {
  if (event === 'E1') return facts.website ? websitePaymentEmail(facts) : downpaymentEmail(facts)
  const locale = facts.locale === 'ar' ? 'ar' : 'en'
  const copy =
    facts.website && isWebsiteEvent(event)
      ? (locale === 'ar' ? WEBSITE_AR : WEBSITE_EN)[event]
      : (locale === 'ar' ? AR : EN)[event]
  const { subject, heading, paragraphs, rows, placement, link } = copy(facts)
  const highlights = paymentHighlights(event, facts, rows)
  const detailRows = rows.filter(
    ([label, value]) =>
      !highlights.some((item) => item.label === label) && (label !== LABELS[locale].payBy || value),
  )
  return {
    subject: oneLine(subject),
    ...renderMagazineEmail({
      locale,
      origin: facts.origin,
      heading,
      intro: highlights.length ? paragraphs.slice(0, 1) : paragraphs,
      highlights,
      paragraphs: highlights.length ? paragraphs.slice(1) : undefined,
      details: {
        heading: facts.website ? listingDetailsHeading(locale) : reservationDetailsHeading(locale),
        rows: detailRows,
        placement,
      },
      action: link,
    }),
  }
}

/** E6 for the team (English): the owner did not pay the rest in time. */
export function unpaidTeamEmail(facts: PaymentEmailFacts): PlaceSubmissionEmail {
  const due = emailDate(facts.balanceDueAt, 'en')
  const body: Body = {
    heading: 'Rejected: did not pay the rest',
    paragraphs: [
      `${facts.businessName} did not pay the rest${balanceDeadlinePassed(facts) ? ` by the deadline (${due})` : ` (rejected by staff before the deadline, ${due || 'none set'})`}. The submission is rejected, the ${numberWord(facts, 'en')} released, and what was received is kept. The owner was told to submit a new application.`,
    ],
    rows: [
      ['Reference', facts.reference],
      ['Business', facts.businessName],
      ...(facts.pageNumber !== null
        ? ([[`${numberWord(facts, 'en', true)} (released)`, String(facts.pageNumber)]] as [
            string,
            string,
          ][])
        : []),
      ['Received (kept)', amount(facts.received, facts.currency)],
      ['Unpaid at expiry', amount(facts.stillToPay, facts.currency)],
    ],
    ...(facts.businessId !== undefined
      ? {
          link: {
            href: `${facts.origin}/admin/collections/businesses/${encodeURIComponent(String(facts.businessId))}`,
            label: 'Open in the admin',
          },
        }
      : {}),
  }
  return {
    subject: oneLine(`Did not pay the rest: ${facts.businessName}`),
    ...renderMagazineEmail({
      locale: 'en',
      origin: facts.origin,
      heading: body.heading,
      intro: body.paragraphs,
      details: { heading: 'Submission details', rows: body.rows },
      action: body.link,
      internal: true,
    }),
  }
}
