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
 * builders, so the wording, the escaping and the WhatsApp link can be tested
 * without sending anything. lib/place-payment-notify reads the business and
 * sends them.
 *
 * English and Arabic; any other language gets English, left to right. Every
 * owner email carries the reference (VD-n), the page (or listing) number, the amounts and
 * the deadline that matters; the ones that ask for money also carry the
 * company's payment instructions and a WhatsApp link. The link carries the
 * business name and reference, with a field for the owner to complete.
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
  /** The company's Whish number (Settings): every "pay by Whish to" line. */
  whishNumber: string
  /**
   * The company's WhatsApp number, the site's own (NEXT_PUBLIC_WHATSAPP_NUMBER,
   * the floating button's): every WhatsApp link in the emails (1 December
   * 2026). Empty or unset falls back to the Whish number, so a link never
   * points nowhere.
   */
  whatsappNumber?: string | null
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
  /** E6 team copy: the listing's id for the admin link. */
  businessId?: number
  /** When the email is written (ISO); E6 says "the deadline was" only once it has passed. */
  now?: string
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

/** Opens the company chat with the business reference and a field for the owner to complete. */
export function whatsappLink(args: {
  /** The company's WhatsApp number, any format ("+961 79 338 358", "0096179338358"). */
  number: string
  businessName: string
  reference: string
  locale: EmailLocale
  cash?: boolean
  balance?: boolean
}): string {
  const digits = args.number.replace(/\D/g, '').replace(/^00/, '')
  const name = oneLine(args.businessName)
  const reference = oneLine(args.reference)
  const ar = args.locale === 'ar'
  const greeting = ar ? 'فريق فارديينيا المحترم،' : 'Dear Vardenia Team,'
  const payment = ar
    ? args.balance
      ? 'المبلغ المتبقي الخاص بـ'
      : 'الدفعة الأولى الخاصة بـ'
    : args.balance
      ? 'the remaining balance'
      : 'the downpayment'
  const text = ar
    ? args.cash
      ? `أرغب في زيارة مكتبكم لدفع ${payment} ${name} (المرجع: ${reference}).\n\nالتاريخ والوقت المقترحان: `
      : `دفعت ${payment} ${name} (المرجع: ${reference}) عبر Whish.\n\nرقم الهاتف الذي دفعت منه: `
    : args.cash
      ? `I would like to visit your office to pay ${payment} for ${name} (reference ${reference}).\n\nMy proposed date and time: `
      : `I paid ${payment} for ${name} (reference ${reference}) via Whish.\n\nWhish sender phone number: `
  return `https://wa.me/${digits}?text=${encodeURIComponent(`${greeting}\n\n${text}`)}`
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
  | 'whish'
  | 'toReturn'
  | 'returned'
  | 'endsOn'
  | 'whatsapp'
  | 'whatsappCash'
  | 'whatsappNumber'
  | 'apply',
  string
>

const LABELS: Record<EmailLocale, Labels> = {
  en: {
    reference: 'Reference',
    page: 'Page number',
    listing: 'Listing number',
    released: 'released',
    price: 'Price for one year',
    downpayment: 'Downpayment',
    received: 'Received',
    stillToPay: 'Still to pay',
    payNow: 'To pay now',
    payBy: 'Pay by',
    whish: 'Whish number',
    toReturn: 'To be returned',
    returned: 'Returned',
    endsOn: 'Listed until',
    whatsapp: 'Report a payment on WhatsApp',
    whatsappCash: 'Plan your visit on WhatsApp',
    whatsappNumber: 'WhatsApp',
    apply: 'Submit a new form',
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
    whish: 'رقم Whish',
    toReturn: 'المبلغ الذي سيُعاد',
    returned: 'المبلغ المُعاد',
    endsOn: 'مُدرج حتى',
    whatsapp: 'أبلغنا عن دفعتك عبر واتساب',
    whatsappCash: 'نسّق زيارتك عبر واتساب',
    whatsappNumber: 'واتساب',
    apply: 'أرسل نموذجاً جديداً',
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

/** The number WhatsApp links open: the site's WhatsApp, else the Whish number. */
const chatNumber = (f: PaymentEmailFacts) => f.whatsappNumber?.trim() || f.whishNumber

const waLink = (f: PaymentEmailFacts, l: Labels) => ({
  href: waHref(f),
  label: isCash(f) ? l.whatsappCash : l.whatsapp,
})

/*
 * How to pay Vardenia, in the owner's own choice (28 November 2026). Whish is
 * the default and reads exactly as before; cash is paid at the office.
 */
const isCash = (f: PaymentEmailFacts) => f.paysBy === 'cash'

const payTo = (f: PaymentEmailFacts, locale: EmailLocale) =>
  f.paysBy === 'either'
    ? locale === 'ar'
      ? `عبر Whish إلى الرقم ${leftToRight(f.whishNumber)} أو نقدًا في مكتبنا`
      : `by Whish to ${f.whishNumber} or in cash at our office`
    : isCash(f)
      ? locale === 'ar'
        ? 'نقدًا في مكتبنا'
        : 'in cash at our office'
      : locale === 'ar'
        ? `عبر Whish إلى الرقم ${leftToRight(f.whishNumber)}`
        : `by Whish to ${f.whishNumber}`

const referenceNote = (f: PaymentEmailFacts, locale: EmailLocale) =>
  f.paysBy === 'either'
    ? locale === 'ar'
      ? ` اكتب مرجعك ${f.reference} في ملاحظة Whish، أو أحضره معك.`
      : ` Write your reference ${f.reference} in the Whish note, or bring it with you.`
    : isCash(f)
      ? locale === 'ar'
        ? ` أحضر مرجعك ${f.reference} معك.`
        : ` Bring your reference ${f.reference} with you.`
      : locale === 'ar'
        ? ` اكتب مرجعك ${f.reference} في ملاحظة Whish إن أمكن.`
        : ` Write your reference ${f.reference} in the Whish note if you can.`

const fromYourPhone = (f: PaymentEmailFacts, locale: EmailLocale) =>
  isCash(f)
    ? ''
    : locale === 'ar'
      ? '، من رقم الهاتف الذي أدخلته في النموذج'
      : ', from the phone number you gave in the form'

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

/** The chat with the company on WhatsApp, prefilled with the business and its reference. */
const waHref = (f: PaymentEmailFacts, balance = f.paysBy === 'either') =>
  whatsappLink({
    number: chatNumber(f),
    businessName: f.businessName,
    reference: f.reference,
    locale: f.locale,
    cash: isCash(f),
    balance,
  })

/** A sentence whose word "WhatsApp" opens that chat. */
const onWhatsApp = (locale: EmailLocale, text: string, href: string): EmailParagraph => ({
  text,
  link: { href, word: locale === 'ar' ? 'واتساب' : 'WhatsApp' },
})

/** The line under the payment request: another Whish number, or when to come with cash. */
const otherNumber = (f: PaymentEmailFacts, locale: EmailLocale, href = waHref(f)): EmailParagraph =>
  onWhatsApp(
    locale,
    isCash(f)
      ? locale === 'ar'
        ? 'يرجى إبلاغنا عبر واتساب بموعد زيارتك لمكتبنا.'
        : 'Please let us know on WhatsApp when you plan to visit our office.'
      : locale === 'ar'
        ? 'تدفع من رقم آخر؟ أخبرنا على واتساب بالرقم الذي دفعت منه لنجد دفعتك.'
        : 'Paying from another number? Tell us on WhatsApp which number you paid from, so we can find your payment.',
    href,
  )

/** The reminders' "already paid?" line. */
const alreadyPaid = (f: PaymentEmailFacts, locale: EmailLocale): EmailParagraph =>
  isCash(f)
    ? locale === 'ar'
      ? 'دفعت؟ شكراً لك.'
      : 'Already paid? Thank you.'
    : onWhatsApp(
        locale,
        locale === 'ar'
          ? 'دفعت؟ شكراً لك. إذا دفعت من رقم آخر فأخبرنا على واتساب بالرقم لنجد دفعتك.'
          : 'Already paid? Thank you. If you paid from another number, tell us on WhatsApp which one, so we can find your payment.',
        waHref(f),
      )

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
            ? `لا تستطيع المجيء إلى المكتب؟ يمكنك أيضاً الدفع عبر Whish إلى الرقم ${leftToRight(f.whishNumber)}، واكتب مرجعك ${f.reference} في ملاحظة Whish.`
            : `Can't come to the office? You can also pay by Whish to ${f.whishNumber}; write your reference ${f.reference} in the Whish note.`,
        ]
      : [
          locale === 'ar'
            ? `تفضّل الدفع نقداً؟ يمكنك أيضاً الدفع في مكتبنا، وأحضر مرجعك ${f.reference} معك.`
            : `Prefer cash? You can also pay at our office; bring your reference ${f.reference} with you.`,
        ]

/** The rest of the price can be paid by Whish or in cash, whatever the downpayment was. */
const forTheRest = (f: PaymentEmailFacts): PaymentEmailFacts => ({ ...f, paysBy: 'either' })

/** The company number row: the Whish number to pay to, or (cash) the WhatsApp number to reach us. */
const numberRow = (f: PaymentEmailFacts, l: Labels): [string, string] =>
  isCash(f) ? [l.whatsappNumber, chatNumber(f)] : [l.whish, f.whishNumber]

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

/** E1 combines the first payment request and the magazine reservation details. */
function downpaymentEmail(f: PaymentEmailFacts): PlaceSubmissionEmail {
  const locale = f.locale === 'ar' ? 'ar' : 'en'
  const ar = locale === 'ar'
  const l = LABELS[locale]
  const deadline = deadlineHighlight(f.downpaymentDueAt, locale)
  const rest = amount(f.price - f.downpaymentAmount, f.currency)
  const cash = isCash(f)
  const placement = layoutLine(f, locale)
  const whatsappHref = waHref({ ...f, locale }, false)
  const sameName = oneLine(f.businessName) === oneLine(f.ownerName)
  const reserved =
    f.pageNumber === null
      ? ''
      : ar
        ? ` ${numberWord(f, locale)} ${f.pageNumber} محجوز لك.`
        : ` ${numberWord(f, locale, true)} ${f.pageNumber} is reserved for you.`

  const instructions = ar
    ? `ادفع الدفعة الأولى ${payTo(f, locale)}${fromYourPhone(f, locale)}.${referenceNote(f, locale)}`
    : `Pay ${payTo(f, locale)}${fromYourPhone(f, locale)}.${referenceNote(f, locale)}`
  const contact = otherNumber(f, locale, whatsappHref)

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
      contact,
    ],
    action: {
      href: whatsappHref,
      label: cash ? l.whatsappCash : l.whatsapp,
    },
    details: {
      heading: reservationDetailsHeading(locale),
      placement,
      rows: [
        [l.reference, f.reference],
        ...(placement.length ? [] : pageRow(f, l)),
        [priceLabel(f, locale), amount(f.price, f.currency)],
        ...(cash ? [numberRow(f, l)] : []),
      ],
    },
    followup: {
      heading: ar ? 'ماذا يحدث بعد الدفع؟' : 'What happens after payment',
      paragraphs: ar
        ? [
            `نراجع طلبك بعد استلام الدفعة الأولى. في حال القبول، تدفع المبلغ المتبقي (${leftToRight(rest)}) ${withinDays(f.balanceDeadlineDays, locale)} من القبول. وإذا تعذّر قبول الطلب، نعيد إليك الدفعة الأولى ${refundTo(f, locale, 'it was')}.`,
            ...(deadline
              ? [`إذا لم تصلنا الدفعة الأولى بحلول الموعد، يُحرَّر ${numberWord(f, locale)}.`]
              : []),
          ]
        : [
            `We review your submission once we receive the downpayment. If accepted, you pay the rest (${rest}) ${withinDays(f.balanceDeadlineDays, locale)} of acceptance. If we decline your submission, we return your downpayment ${refundTo(f, locale, 'it was')}.`,
            ...(deadline
              ? [
                  `If we don’t receive the downpayment by the deadline, the ${numberWord(f, locale)} is released.`,
                ]
              : []),
          ],
    },
  })

  return {
    ...content,
    subject: oneLine(
      ar ? `ادفع الدفعة الأولى لـ ${f.businessName}` : `Pay the downpayment for ${f.businessName}`,
    ),
  }
}

type Copy = (f: PaymentEmailFacts) => { subject: string } & Body

const EN: Record<Exclude<PaymentEvent, 'E1'>, Copy> = {
  E1c: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: `Reminder: the downpayment for ${oneLine(f.businessName)}`,
      heading: 'A reminder about your downpayment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have not received the downpayment of ${amount(f.downpaymentAmount, f.currency)} for ${f.businessName} yet. Pay it ${payTo(f, 'en')} by ${due || 'the deadline'}, or the ${numberWord(f, 'en')} will be released.`,
        ...otherWay(f, 'en'),
        alreadyPaid(f, 'en'),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
    }
  },
  E2: (f) => {
    const l = LABELS.en
    return {
      subject: 'We received your downpayment',
      heading: 'Downpayment received',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We received your downpayment of ${amount(f.received, f.currency)} for ${f.businessName}. Thank you.`,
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
      heading: 'Your business is accepted',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `Good news: we accepted ${f.businessName} for Vardenia.`,
        `Pay the rest, ${amount(f.stillToPay, f.currency)}, ${payTo(f, 'en')} ${withinDays(f.balanceDeadlineDays, 'en')}${due ? `, by ${due}` : ''}.${referenceNote(f, 'en')}`,
        otherNumber(f, 'en'),
        `If the rest is not received by ${due || 'the deadline'}, the application ends and the ${numberWord(f, 'en')} is released.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'en'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
    }
  },
  E3paid: (f) => ({
    subject: `${oneLine(f.businessName)} is accepted`,
    heading: 'Your business is accepted',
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
        `The rest of the price for ${f.businessName}, ${amount(f.stillToPay, f.currency)}, is due on ${due}. Pay it ${payTo(f, 'en')}.`,
        `If it is not received by then, the application ends and the ${numberWord(f, 'en')} is released.`,
        alreadyPaid(f, 'en'),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
    }
  },
  E5: (f) => {
    const l = LABELS.en
    return {
      subject: 'About your Vardenia application',
      heading: 'We could not accept your business',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `Thank you for sending ${f.businessName}. We are sorry, but we did not accept it this time.`,
        ...(f.sharedReason ? [`The reason: ${f.sharedReason}`] : []),
        `We will return your ${amount(toReturn(f), f.currency)} ${refundTo(f, 'en', 'you')}.`,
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
      subject: 'Your downpayment has been returned',
      heading: 'We returned your downpayment',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have returned ${amount(f.refunded, f.currency)} for ${f.businessName} ${refundTo(f, 'en', 'you')}.`,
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
        ? 'The deadline to pay the rest has passed'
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
        'To appear in Vardenia, please submit a new form.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(f.stillToPay, f.currency)],
      ],
      link: applyLink(f, l),
    }
  },
  E7: (f) => {
    const l = LABELS.en
    const due = emailDueTime(f.downpaymentDueAt, 'en')
    return {
      subject: 'The time to pay the downpayment is over',
      heading: 'The time to pay the downpayment is over',
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We did not receive the downpayment for ${f.businessName}${due ? ` by ${due}` : ' in time'}, so the ${numberWord(f, 'en')} has been released.`,
        'To appear in Vardenia, please submit a new form.',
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
      : `the downpayment of ${amount(f.downpaymentAmount, f.currency)}`
    return {
      subject: `New deadline for ${oneLine(f.businessName)}: ${due}`,
      heading: 'Your deadline has been extended',
      placement: layoutLine(f, 'en'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'en'),
        `We have extended the deadline to pay ${what} for ${f.businessName}. The new date is ${due}.`,
        `Pay it ${payTo(g, 'en')} by ${due || 'the new deadline'}.${referenceNote(g, 'en')}`,
        ...otherWay(g, 'en'),
        otherNumber(g, 'en'),
        'This date replaces the one in our earlier emails.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        rest
          ? [l.payNow, amount(f.stillToPay, f.currency)]
          : [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
        numberRow(g, l),
      ],
      link: waLink(g, l),
    }
  },
  E10: (f) => {
    const l = LABELS.en
    return {
      subject: `Payment received: ${oneLine(f.businessName)} is fully paid`,
      heading: 'Thank you, you are fully paid',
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
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(0, f.currency)],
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
        `لم تصلنا بعد الدفعة الأولى وقدرها ${arabicAmount(f.downpaymentAmount, f.currency)} لـ ${f.businessName}. ادفعها ${payTo(f, 'ar')} بحلول ${due || 'الموعد المحدد'}، وإلا يُحرَّر ${numberWord(f, 'ar')}.`,
        ...otherWay(f, 'ar'),
        alreadyPaid(f, 'ar'),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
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
      heading: 'تم قبول مكانك',
      placement: layoutLine(f, 'ar'),
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `خبر سار: قبلنا ${f.businessName} في فارديينيا.`,
        `ادفع المبلغ المتبقي وقدره ${arabicAmount(f.stillToPay, f.currency)} ${payTo(f, 'ar')} ${withinDays(f.balanceDeadlineDays, 'ar')}${due ? `، بحلول ${due}` : ''}.${referenceNote(f, 'ar')}`,
        otherNumber(f, 'ar'),
        `إذا لم يصلنا المبلغ المتبقي بحلول ${due || 'الموعد المحدد'} ينتهي الطلب ويُحرَّر ${numberWord(f, 'ar')}.`,
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [priceLabel(f, 'ar'), amount(f.price, f.currency)],
        [l.received, amount(f.received, f.currency)],
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
    }
  },
  E3paid: (f) => ({
    subject: `تم قبول ${oneLine(f.businessName)}`,
    heading: 'تم قبول مكانك',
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
        `المبلغ المتبقي لـ ${f.businessName}، وقدره ${arabicAmount(f.stillToPay, f.currency)}، مستحق في ${due}. ادفعه ${payTo(f, 'ar')}.`,
        `إذا لم يصلنا قبل ذلك ينتهي الطلب ويُحرَّر ${numberWord(f, 'ar')}.`,
        alreadyPaid(f, 'ar'),
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        [l.payNow, amount(f.stillToPay, f.currency)],
        [l.payBy, due],
        numberRow(f, l),
      ],
      link: waLink(f, l),
    }
  },
  E5: (f) => {
    const l = LABELS.ar
    return {
      subject: 'بخصوص طلبك في فارديينيا',
      heading: 'لم نتمكن من قبول مكانك',
      paragraphs: [
        magazineGreeting(f.ownerName, 'ar'),
        `شكراً لإرسال ${f.businessName}. نأسف، لم نقبله هذه المرة.`,
        ...(f.sharedReason ? [`السبب: ${f.sharedReason}`] : []),
        `سنعيد إليك ${arabicAmount(toReturn(f), f.currency)} ${refundTo(f, 'ar', 'you')}.`,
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
        `أعدنا إليك ${arabicAmount(f.refunded, f.currency)} عن ${f.businessName} ${refundTo(f, 'ar', 'you')}.`,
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
        'لتظهر في فارديينيا، يرجى إرسال نموذج جديد.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l, true),
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(f.stillToPay, f.currency)],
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
        'لتظهر في فارديينيا، يرجى إرسال نموذج جديد.',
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
        otherNumber(g, 'ar'),
        'هذا الموعد يحلّ محلّ الموعد المذكور في رسائلنا السابقة.',
      ],
      rows: [
        [l.reference, f.reference],
        ...pageRow(f, l),
        rest
          ? [l.payNow, amount(f.stillToPay, f.currency)]
          : [l.downpayment, amount(f.downpaymentAmount, f.currency)],
        [l.payBy, due],
        numberRow(g, l),
      ],
      link: waLink(g, l),
    }
  },
  E10: (f) => {
    const l = LABELS.ar
    return {
      subject: `تم استلام الدفعة: ${oneLine(f.businessName)} مدفوع بالكامل`,
      heading: 'شكراً لك، تم الدفع بالكامل',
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
        [l.received, amount(f.received, f.currency)],
        [l.stillToPay, amount(0, f.currency)],
      ],
    }
  },
}

type FollowupEvent = Exclude<PaymentEvent, 'E1'>

const AMOUNT_HIGHLIGHTS: Partial<Record<FollowupEvent, (keyof Labels)[]>> = {
  E1c: ['downpayment'],
  E2: ['received'],
  E3: ['payNow'],
  E3paid: ['received'],
  E4: ['payNow'],
  E5: ['toReturn'],
  E9: ['payNow', 'downpayment'],
  E10: ['received'],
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
          : null
  const deadline = deadlineHighlight(dueAt, locale)
  return deadline ? [...highlights, deadline] : highlights
}

/** The owner's email for one payment event. */
export function paymentEmail(event: PaymentEvent, facts: PaymentEmailFacts): PlaceSubmissionEmail {
  if (event === 'E1') return downpaymentEmail(facts)
  const locale = facts.locale === 'ar' ? 'ar' : 'en'
  const { subject, heading, paragraphs, rows, placement, link } = (locale === 'ar' ? AR : EN)[
    event
  ](facts)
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
      details: { heading: reservationDetailsHeading(locale), rows: detailRows, placement },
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
      `${facts.businessName} did not pay the rest${balanceDeadlinePassed(facts) ? ` by the deadline (${due})` : ` (rejected by staff before the deadline, ${due || 'none set'})`}. The submission is rejected, the ${numberWord(facts, 'en')} released, and what was received is kept. The owner was told to submit a new form.`,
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
      ['Still to pay', amount(facts.stillToPay, facts.currency)],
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
