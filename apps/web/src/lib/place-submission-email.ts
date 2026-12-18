import type { Locale } from '@vardenia/i18n'

import { escapeHtml, oneLine, paragraphHtml, type EmailParagraph } from './email-content'
import { emailPalette } from './email-palette'
import { governorateLabel } from './labels'
import { websiteRegionName } from '@vardenia/core/website-location'
import {
  magazineGreeting,
  renderMagazineEmail,
  renderSimpleEmail,
  reservationDetailsHeading,
} from './magazine-email'

/**
 * The team alert sent after a place is submitted (E1b), and the plain
 * rejection notice. Pure builders so the wording and the escaping can be tested
 * without sending anything. Finish (lib/place-submission-finish) sends the
 * alert.
 *
 * The owner's own email on a finish is E1, "pay the downpayment"
 * (lib/place-payment-email, spec v4): it replaced the first version's
 * confirmation, so the owner gets one email, not two.
 *
 * Every user-supplied string goes through escapeHtml.
 */

/**
 * Where team alerts about new places and branches go: a dedicated address if
 * set, else where error alerts go. Null when neither is configured.
 */
export const teamAlertAddress = (): string | null =>
  process.env.PLACE_SUBMISSION_ALERT_TO?.trim() || process.env.ERROR_ALERT_TO?.trim() || null

export interface PlaceSubmissionEmailArgs {
  businessId: number | string
  businessName: string
  governorate: string
  listingNumber: number
  issueTitle: string
  /**
   * Every place of the form as one line each ("All Lebanon 2026 · Half page ·
   * Page 62, position 3 · No. 362"), when it has more than one (1 December
   * 2026); then they replace the single number and issue rows.
   */
  places?: string[]
  ownerName: string
  ownerEmail: string
  ownerPhone: string
  /** VD-<n>. */
  reference: string
  /** siteOrigin() */
  origin: string
}

export interface PlaceSubmissionEmail {
  subject: string
  html: string
  /** The plain-text part, which some phones and watches show instead of the HTML. */
  text: string
}

const FONT = "Georgia,'Times New Roman',serif"

/** The shared email layout (also lib/branch-email). */
export function emailLayout(opts: {
  lang: string
  dir: 'ltr' | 'rtl'
  heading: string
  paragraphs: EmailParagraph[]
  rows?: [string, string][]
  link?: { href: string; label: string }
}): string {
  // The Tourism Magazine design, like every other email (2 December 2026).
  return renderSimpleEmail({
    locale: opts.lang,
    heading: opts.heading,
    paragraphs: opts.paragraphs,
    rows: opts.rows,
    link: opts.link,
  }).html
}

export function placeSubmissionEmails(args: PlaceSubmissionEmailArgs): {
  team: PlaceSubmissionEmail
} {
  const name = oneLine(args.businessName)

  // The slug ("keserwan") reads as a typo in an email; the team reads English.
  const content = renderMagazineEmail({
    locale: 'en',
    origin: args.origin,
    heading: 'A new place was submitted',
    intro: [
      'The owner accepted the terms. It waits for the down payment, then for review. Nothing is public.',
    ],
    details: {
      heading: 'Submission details',
      rows: [
        ['Reference', args.reference],
        ['Business', args.businessName],
        ['Governorate', governorateLabel(args.governorate, 'en')],
        ...((args.places?.length ?? 0) > 1
          ? (args.places ?? []).map((line, i): [string, string] => [`Place ${i + 1}`, line])
          : ([
              ['Listing number', String(args.listingNumber)],
              ['Issue', args.issueTitle],
            ] as [string, string][])),
        ['Owner', args.ownerName],
        ['Email', args.ownerEmail],
        ['Phone', args.ownerPhone],
      ],
    },
    action: {
      href: `${args.origin}/admin/collections/businesses/${encodeURIComponent(String(args.businessId))}`,
      label: 'Open in the admin',
    },
    internal: true,
  })
  const team: PlaceSubmissionEmail = {
    subject: `New place submitted: ${name}`,
    ...content,
  }

  return { team }
}

/**
 * The team alert for the website-only form (7 December 2026): no issue or
 * number, the region and city instead, and the full price to wait for.
 */
export function websiteSubmissionEmails(
  args: Omit<PlaceSubmissionEmailArgs, 'listingNumber' | 'issueTitle' | 'places'> & {
    /** The website region (core website-location) and town. */
    region: string
    town: string
  },
): { team: PlaceSubmissionEmail } {
  const name = oneLine(args.businessName)
  const content = renderMagazineEmail({
    locale: 'en',
    origin: args.origin,
    heading: 'A new website listing was submitted',
    intro: [
      'Website only (tier Bronze, no magazine page). The owner accepted the terms. It waits for the full payment, then for review. Nothing is public.',
    ],
    details: {
      heading: 'Submission details',
      rows: [
        ['Reference', args.reference],
        ['Business', args.businessName],
        ['Form', 'Website only'],
        ['Region', websiteRegionName(args.region, 'en')],
        ...(args.town ? ([['Town', args.town]] as [string, string][]) : []),
        ['Owner', args.ownerName],
        ['Email', args.ownerEmail],
        ['Phone', args.ownerPhone],
      ],
    },
    action: {
      href: `${args.origin}/admin/collections/businesses/${encodeURIComponent(String(args.businessId))}`,
      label: 'Open in the admin',
    },
    internal: true,
  })
  return { team: { subject: `New website listing submitted: ${name}`, ...content } }
}

export interface PlaceRejectionEmailArgs {
  ownerName: string
  businessName: string
  /** VD-<n>. */
  reference: string
  /** Staff's reason. Used only when `shareReason` is true. */
  reason: string
  shareReason: boolean
  locale: Locale
  /** siteOrigin() */
  origin: string
}

interface RejectionCopy {
  subject: string
  heading: string
  notAccepted: (business: string) => string
  reasonIntro: string
  again: string
  link: string
  reference: string
}

const REJECTION_COPY: Record<'en' | 'ar', RejectionCopy> = {
  en: {
    subject: 'About your Vardenia listing',
    heading: 'We could not accept your listing',
    notAccepted: () =>
      'Thank you for submitting your application. We are sorry, but we could not accept it this time.',
    reasonIntro: 'The reason:',
    again: 'You are welcome to submit a new application using the relevant listing form.',
    link: 'Apply again',
    reference: 'Reference',
  },
  ar: {
    subject: 'بخصوص إدراج مكانك في فارديينيا',
    heading: 'لم نتمكن من قبول طلبك',
    notAccepted: () => 'شكراً لتقديم طلبك. نأسف، لم نتمكن من قبوله هذه المرة.',
    reasonIntro: 'السبب:',
    again: 'يسعدنا أن تقدّم طلباً جديداً عبر نموذج الإدراج المناسب.',
    link: 'قدّم من جديد',
    reference: 'المرجع',
  },
}

/**
 * The short notice the owner gets when staff reject a submission. Plain: that
 * it was not accepted, the reference, the reason only when staff chose to share
 * it, and where to apply again. Nothing about payment. The reason is staff text
 * and is escaped by the shared layout like every other string.
 */
export function placeRejectionEmail(args: PlaceRejectionEmailArgs): PlaceSubmissionEmail {
  const locale = args.locale === 'ar' ? 'ar' : 'en'
  const copy = REJECTION_COPY[locale]
  const reason = args.shareReason ? args.reason.trim() : ''
  return {
    subject: copy.subject,
    ...renderMagazineEmail({
      locale,
      origin: args.origin,
      heading: copy.heading,
      intro: [
        magazineGreeting(args.ownerName, locale),
        copy.notAccepted(args.businessName),
        ...(reason ? [`${copy.reasonIntro} ${reason}`] : []),
        copy.again,
      ],
      details: {
        heading: reservationDetailsHeading(locale),
        rows: [[copy.reference, args.reference]],
      },
      action: {
        href: `${args.origin}${locale === 'ar' ? '/ar' : ''}/magazine-places`,
        label: copy.link,
      },
    }),
  }
}
