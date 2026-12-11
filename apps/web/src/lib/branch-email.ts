import { dirFor, type Locale } from '@vardenia/i18n'
import { oneLine } from './email-content'
import { emailLayout } from './place-submission-email'

/**
 * The two messages sent after a partner adds a branch (Task 9): one to the
 * team, who review and publish it, one to the partner. Pure builders, like
 * lib/place-submission-email, whose layout and escaping they share: every
 * value goes through escapeHtml inside emailLayout, and the subject is kept
 * on one line. The partner copy has no link (nothing is public yet); English
 * and Arabic, any other language gets the English copy.
 */

export interface BranchEmailArgs {
  listingId: number | string
  branchName: string
  sourceName: string
  /** The source's brand; null when the restaurant has none yet (chosen on publish). */
  brandName: string | null
  /** An extra branch beyond the free ones: paid before review. */
  paid: boolean
  governorate: string
  city?: string
  address: string
  partnerName: string
  partnerEmail: string
  locale: Locale
  /** siteOrigin() */
  origin: string
}

export interface BranchEmail {
  subject: string
  html: string
}

interface PartnerCopy {
  subject: string
  heading: string
  hello: (name: string) => string
  received: (branch: string) => string
  review: string
  /** An extra branch: the team will contact them about the add-on. No price. */
  paid: string
  closing: string
}

const PARTNER_COPY: Record<'en' | 'ar', PartnerCopy> = {
  en: {
    subject: 'We have received your new branch',
    heading: 'Thank you for your request',
    hello: (name) => `${name},`,
    received: (branch) => `We have received your request to add ${branch}.`,
    review:
      'Our team will review the branch before it goes live. Nothing is public yet; we will write to you once it has been checked.',
    paid: 'This branch is beyond the free branches of your restaurant, so it is a paid add-on. Our team will contact you about the payment; the review starts once it is paid.',
    closing: 'The Vardenia team',
  },
  ar: {
    subject:
      '\u0648\u0635\u0644\u0646\u0627 \u0637\u0644\u0628 \u0641\u0631\u0639\u0643 \u0627\u0644\u062c\u062f\u064a\u062f',
    heading: '\u0634\u0643\u0631\u0627\u064b \u0639\u0644\u0649 \u0637\u0644\u0628\u0643',
    hello: (name) => `${name}\u060c`,
    received: (branch) =>
      `\u0648\u0635\u0644\u0646\u0627 \u0637\u0644\u0628 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0641\u0631\u0639 ${branch}.`,
    review:
      '\u0633\u064a\u0631\u0627\u062c\u0639 \u0641\u0631\u064a\u0642\u0646\u0627 \u0627\u0644\u0641\u0631\u0639 \u0642\u0628\u0644 \u0646\u0634\u0631\u0647. \u0644\u0627 \u0634\u064a\u0621 \u0645\u0646\u0634\u0648\u0631 \u0628\u0639\u062f\u060c \u0648\u0633\u0646\u0643\u062a\u0628 \u0625\u0644\u064a\u0643 \u0628\u0639\u062f \u0627\u0644\u062a\u062d\u0642\u0642 \u0645\u0646\u0647.',
    paid: '\u0647\u0630\u0627 \u0627\u0644\u0641\u0631\u0639 \u064a\u062a\u062c\u0627\u0648\u0632 \u0627\u0644\u0641\u0631\u0648\u0639 \u0627\u0644\u0645\u062c\u0627\u0646\u064a\u0629 \u0644\u0645\u0637\u0639\u0645\u0643\u060c \u0644\u0630\u0644\u0643 \u0641\u0647\u0648 \u0625\u0636\u0627\u0641\u0629 \u0645\u062f\u0641\u0648\u0639\u0629. \u0633\u064a\u062a\u0648\u0627\u0635\u0644 \u0645\u0639\u0643 \u0641\u0631\u064a\u0642\u0646\u0627 \u0628\u0634\u0623\u0646 \u0627\u0644\u062f\u0641\u0639\u060c \u0648\u062a\u0628\u062f\u0623 \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629 \u0628\u0639\u062f \u0627\u0644\u062f\u0641\u0639.',
    closing: '\u0641\u0631\u064a\u0642 \u0641\u0627\u0631\u062f\u064a\u0646\u064a\u0627',
  },
}

export function branchRequestEmails(args: BranchEmailArgs): {
  team: BranchEmail
  partner: BranchEmail
} {
  const team: BranchEmail = {
    subject: `New branch requested: ${oneLine(args.branchName)}`,
    html: emailLayout({
      lang: 'en',
      dir: 'ltr',
      heading: 'A partner added a branch',
      paragraphs: [
        args.paid
          ? 'It is an extra branch, beyond the free ones of this restaurant, so it is a paid add-on. It is saved as a draft with booking off. Record the payment from the listing, then publish it. Nothing is public.'
          : 'It is a free branch, saved as a draft with booking off. Add its hours and photos, then publish it. Nothing is public.',
        args.brandName
          ? `It joins the brand ${args.brandName} when it is published.`
          : `${args.sourceName} has no brand yet: one is made from its name when you publish, unless a similar brand exists, which you are then asked to choose.`,
      ],
      rows: [
        ['Branch', args.branchName],
        ['Copied from', args.sourceName],
        ['Brand', args.brandName ?? 'Chosen on publish'],
        ['Add-on', args.paid ? 'Paid extra branch' : 'Free branch'],
        ['Governorate', args.governorate],
        ['City', args.city ?? ''],
        ['Address', args.address],
        ['Partner', args.partnerName],
        ['Email', args.partnerEmail],
      ],
      link: {
        href: `${args.origin}/admin/collections/businesses/${encodeURIComponent(String(args.listingId))}`,
        label: 'Open in the admin',
      },
    }),
  }

  const arabic = args.locale === 'ar'
  const copy = PARTNER_COPY[arabic ? 'ar' : 'en']
  const partner: BranchEmail = {
    subject: copy.subject,
    html: emailLayout({
      lang: arabic ? 'ar' : 'en',
      dir: arabic ? dirFor('ar') : 'ltr',
      heading: copy.heading,
      paragraphs: [
        copy.hello(args.partnerName),
        copy.received(args.branchName),
        ...(args.paid ? [copy.paid] : []),
        copy.review,
        copy.closing,
      ],
    }),
  }

  return { team, partner }
}

/**
 * The partner's "your branch is live" message, sent once the team publishes a
 * branch (brands and branches PRD, step 1, 11 December 2026): the request
 * email promised "we will write to you once it has been checked". English and
 * Arabic, like the request copy.
 */
export function branchLiveEmail(args: {
  branchName: string
  brandName: string | null
  partnerName: string
  locale: Locale
  /** The public listing page. */
  url: string
}): BranchEmail {
  const arabic = args.locale === 'ar'
  const copy = arabic
    ? {
        subject: 'فرعك منشور الآن',
        heading: 'فرعك منشور',
        live: `${args.branchName} منشور الآن على فاردينيا.`,
        brand: args.brandName ? `يظهر ضمن ${args.brandName} مع باقي الفروع.` : null,
        manage: 'يمكنك تعديل ساعاته وتفاصيله من لوحة التحكم.',
        link: 'عرض الفرع',
        closing: 'فريق فاردينيا',
        hello: `${args.partnerName}،`,
      }
    : {
        subject: 'Your branch is live',
        heading: 'Your branch is live',
        live: `${args.branchName} is now live on Vardenia.`,
        brand: args.brandName
          ? `It appears under ${args.brandName}, with the other branches.`
          : null,
        manage: 'You can change its hours and details from your dashboard.',
        link: 'View the branch',
        closing: 'The Vardenia team',
        hello: `${args.partnerName},`,
      }
  return {
    subject: copy.subject,
    html: emailLayout({
      lang: arabic ? 'ar' : 'en',
      dir: arabic ? dirFor('ar') : 'ltr',
      heading: copy.heading,
      paragraphs: [
        copy.hello,
        copy.live,
        ...(copy.brand ? [copy.brand] : []),
        copy.manage,
        copy.closing,
      ],
      link: { href: args.url, label: copy.link },
    }),
  }
}
