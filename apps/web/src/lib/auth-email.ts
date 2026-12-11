/**
 * The two emails that carry a link somebody has to click.
 *
 * Payload builds both by default and both defaults point into the admin panel:
 * verification at `/admin/customers/verify/<token>`, reset at
 * `/admin/reset-password?token=...`. For a staff user that is right. For a
 * customer it is a dead end - `admin.user` binds the panel to the `users`
 * collection, so they arrive somewhere they cannot even sign in.
 *
 * That made sign-up impossible to complete rather than merely awkward:
 * `verify: true` means an account does nothing until the address is proven, and
 * the only thing that proves it was a link to the wrong place.
 *
 * # Both languages in one message
 *
 * Not one language chosen. The same decision as the 404 page, and for a stronger
 * reason here: a reset can be triggered by somebody who booked as a guest months
 * ago, or by staff from the admin, and in neither case do we know what they
 * read. Guessing produces a message a reader cannot act on. Two short paragraphs
 * they can, and the Arabic is marked `dir="rtl"` so it renders properly rather
 * than as reversed punctuation.
 *
 * # Shape of the message
 *
 * A plain-text part as well as HTML, like the booking confirmation, because
 * HTML-only mail with a single link in it is the exact shape every spam filter
 * is looking for. Unlike the booking confirmation these must carry a link, so
 * the link is written out in full rather than hidden behind "click here" - a URL
 * somebody can read and compare to the address bar is the difference between our
 * mail and the mail pretending to be ours.
 */

import { CONTACT } from './contact'
import type { EmailParagraph } from './email-content'
import { renderMagazineEmail, renderSimpleEmail } from './magazine-email'

/**
 * Where the links point.
 *
 * Built from NEXT_PUBLIC_SITE_URL, which every environment already sets because
 * the printed QR codes depend on it. Falls back to localhost so a developer
 * pressing sign-up does not get a link to `undefined/account/verify/...`.
 */
export function siteOrigin(value: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  try {
    return new URL(value ?? 'http://localhost:3000').origin
  } catch {
    return 'http://localhost:3000'
  }
}

/**
 * The token goes in the path, not the query string.
 *
 * It has to be in the URL somewhere - an email can only carry a URL - but a path
 * segment is less widely captured than a query parameter, which analytics and
 * proxies routinely log in full. Neither is secret-safe, which is why both
 * tokens are single-use and short-lived.
 */
export const verifyUrl = (token: string, origin = siteOrigin()) =>
  `${origin}/account/verify/${encodeURIComponent(token)}`

export const resetUrl = (token: string, origin = siteOrigin()) =>
  `${origin}/account/reset/${encodeURIComponent(token)}`

export interface AuthEmailContent {
  subject: string
  html: string
  text: string
}

interface Copy {
  subject: string
  heading: string
  en: string
  ar: string
  action: string
  ignoreEn: string
  ignoreAr: string
}

const VERIFY: Copy = {
  subject: 'Confirm your email - تأكيد بريدك الإلكتروني',
  heading: 'Confirm your email',
  en: 'Welcome to Vardenia. Open the link below to confirm this address, and your account is ready.',
  ar: 'أهلًا بك في فاردينيا. افتح الرابط أدناه لتأكيد هذا العنوان، وسيصبح حسابك جاهزًا.',
  action: 'Confirm this address',
  ignoreEn: 'If you did not create an account, you can ignore this message.',
  ignoreAr: 'إذا لم تنشئ حسابًا، يمكنك تجاهل هذه الرسالة.',
}

const RESET: Copy = {
  subject: 'Set your password - تعيين كلمة المرور',
  heading: 'Set your password',
  // 1 hour: Payload's default reset expiration, which customers keep (PRD v2).
  en: 'Open the link below to choose a password for your Vardenia account. The link works once, for 1 hour; after that, ask for a new one from the sign-in page.',
  ar: 'افتح الرابط أدناه لاختيار كلمة مرور لحسابك في فاردينيا. يعمل الرابط مرة واحدة ولمدة ساعة واحدة، وبعدها يمكنك طلب رابط جديد من صفحة تسجيل الدخول.',
  action: 'Set a password',
  ignoreEn: 'If you did not ask for this, you can ignore this message and nothing will change.',
  ignoreAr: 'إذا لم تطلب ذلك، تجاهل هذه الرسالة ولن يتغير شيء.',
}

/** `later`: extra closing lines, after the Arabic (the partner sign-in address). */
function render(copy: Copy, url: string, later: EmailParagraph[] = []): AuthEmailContent {
  const text = [
    copy.heading,
    '',
    copy.en,
    '',
    url,
    '',
    copy.ignoreEn,
    '',
    '---',
    '',
    copy.ar,
    '',
    url,
    '',
    copy.ignoreAr,
    '',
    'Vardenia',
  ].join('\n')

  // The Tourism Magazine design, English then Arabic (2 December 2026). The
  // address is written out too, for a mail app that hides the button.
  const { html } = renderSimpleEmail({
    locale: 'en',
    heading: copy.heading,
    paragraphs: [copy.en],
    link: { href: url, label: copy.action },
    after: [
      url,
      copy.ignoreEn,
      { text: copy.ar, dir: 'rtl' },
      { text: copy.ignoreAr, dir: 'rtl' },
      ...later,
    ],
  })

  return { subject: copy.subject, html, text }
}

export const verificationEmail = (token: string, origin = siteOrigin()): AuthEmailContent =>
  render(VERIFY, verifyUrl(token, origin))

export const passwordResetEmail = (token: string, origin = siteOrigin()): AuthEmailContent =>
  render(RESET, resetUrl(token, origin))

// ---------------------------------------------------------------------------
// Partners
// ---------------------------------------------------------------------------

/**
 * Where a partner sets or resets their password.
 *
 * A different path from the customer one because the two land on different
 * pages, and those pages post to different collections. A token issued for a
 * business-user is meaningless to `/api/customers/reset-password`, so sending
 * somebody to the wrong page produces a refusal they cannot act on.
 */
export const partnerResetUrl = (token: string, origin = siteOrigin()) =>
  `${origin}/partner/reset/${encodeURIComponent(token)}`

/** Where they sign in afterwards, and every time after that. */
export const partnerLoginUrl = (origin = siteOrigin()) => `${origin}/partner`

/**
 * One message for both the first password and every later one.
 *
 * Onboarding and recovery are the same act from the reader's side - choose a
 * password using a link we sent to an address only they can read - and Payload
 * generates one email for both, so wording that only made sense for a new
 * account would read as nonsense to somebody who had simply forgotten theirs.
 *
 * It carries the sign-in address in the body, which the customer equivalents do
 * not. Owners have to learn where the dashboard lives, and this is the one
 * message every one of them is guaranteed to receive.
 */
/**
 * How long a partner's first set-password link, the invitation, works.
 *
 * It cannot be Payload's default hour: a venue owner reads email when the
 * evening is over, not within sixty minutes of the team creating the account,
 * and an invitation that has died before it is opened is an account nobody can
 * get into. Passed by hooks/inviteBusinessUser as the `expiration` of that one
 * call, and stated in the email so the date is no surprise.
 *
 * An ordinary "forgot password" link keeps Payload's default hour (20 November
 * 2026): a reset link that works for days is days in which a forwarded or
 * leaked email opens the account.
 */
export const PARTNER_INVITE_DAYS = 3
export const PARTNER_INVITE_MS = PARTNER_INVITE_DAYS * 24 * 60 * 60 * 1000

const PARTNER_INVITE: Copy = {
  subject: 'Set your Vardenia password - تعيين كلمة المرور',
  heading: 'Set your password',
  en: `Open the link below to choose a password for your Vardenia partner account. Afterwards you can sign in at any time to see and answer your bookings. The link works for ${PARTNER_INVITE_DAYS} days; after that, ask for a new one from the sign-in page.`,
  ar: `افتح الرابط أدناه لاختيار كلمة مرور لحساب الشريك الخاص بك في فاردينيا. بعد ذلك يمكنك تسجيل الدخول في أي وقت لعرض حجوزاتك والرد عليها. يعمل الرابط لمدة ${PARTNER_INVITE_DAYS} أيام، وبعدها يمكنك طلب رابط جديد من صفحة تسجيل الدخول.`,
  action: 'Set a password',
  ignoreEn: 'If you were not expecting this, you can ignore this message and nothing will change.',
  ignoreAr: 'إذا لم تكن تتوقع هذه الرسالة، تجاهلها ولن يتغير شيء.',
}

const PARTNER_RESET: Copy = {
  subject: 'Reset your Vardenia password - إعادة تعيين كلمة المرور',
  heading: 'Reset your password',
  en: 'Open the link below to choose a new password for your Vardenia partner account. The link works for 1 hour; after that, ask for a new one from the sign-in page.',
  ar: 'افتح الرابط أدناه لاختيار كلمة مرور جديدة لحساب الشريك الخاص بك في فاردينيا. يعمل الرابط لمدة ساعة واحدة، وبعدها يمكنك طلب رابط جديد من صفحة تسجيل الدخول.',
  action: 'Choose a new password',
  ignoreEn:
    'If you did not ask for this, you can ignore this message and your password will not change.',
  ignoreAr: 'إذا لم تطلب ذلك، تجاهل هذه الرسالة ولن تتغير كلمة المرور.',
}

/** `invite` is the first set-password email; otherwise an ordinary reset. */
export function partnerResetEmail(
  token: string,
  origin = siteOrigin(),
  { invite = false }: { invite?: boolean } = {},
): AuthEmailContent {
  const login = partnerLoginUrl(origin)

  /**
   * The dashboard address, in both parts, after everything else.
   *
   * Not a second button. The reset link is the one thing to click now, and a
   * message with two calls to action is a message where half the readers pick
   * the wrong one.
   *
   * Passed to the layout as closing lines (11 December 2026). It used to be
   * spliced into the finished HTML before a closing `</div>` that the Tourism
   * Magazine layout no longer has, so the designed email never showed it.
   */
  const mail = render(invite ? PARTNER_INVITE : PARTNER_RESET, partnerResetUrl(token, origin), [
    { text: `Sign in later at ${login}`, link: { href: login, word: login }, dir: 'ltr' },
    { text: `للدخول لاحقًا: ${login}`, link: { href: login, word: login }, dir: 'rtl' },
  ])
  return { ...mail, text: `${mail.text}\n\nSign in later at: ${login}\nللدخول لاحقًا: ${login}` }
}

/** The bilingual setup invitation sent when a magazine listing creates a partner account. */
export function magazinePartnerInvitationEmail(
  token: string,
  origin = siteOrigin(),
  options: { photosMissing?: boolean } = {},
): AuthEmailContent {
  const copy = PARTNER_INVITE
  const login = partnerLoginUrl(origin)
  // Published without its logo or main photo (website-only, 8 December 2026).
  const photos = options.photosMissing
    ? [
        'Your listing still needs its logo and main photo. After you sign in, we will ask you to add them from your phone.',
        {
          text: 'ما زالت قائمتك تحتاج إلى شعارها وصورتها الرئيسية. بعد تسجيل الدخول، سنطلب منك إضافتها من هاتفك.',
          dir: 'rtl' as const,
        },
      ]
    : []
  return {
    subject: copy.subject,
    ...renderMagazineEmail({
      locale: 'en',
      origin,
      heading: copy.heading,
      intro: [copy.en, { text: copy.ar, dir: 'rtl' }],
      action: { href: partnerResetUrl(token, origin), label: `${copy.action} / تعيين كلمة المرور` },
      followup: {
        paragraphs: [
          ...photos,
          {
            text: 'Sign in later at the partner sign-in page.',
            link: { word: 'partner sign-in page', href: login },
          },
          {
            text: 'للدخول لاحقًا، افتح صفحة تسجيل دخول الشركاء.',
            dir: 'rtl',
            link: { word: 'صفحة تسجيل دخول الشركاء', href: login },
          },
          copy.ignoreEn,
          { text: copy.ignoreAr, dir: 'rtl' },
        ],
      },
    }),
  }
}

/**
 * Notices after a change to the account (21 November 2026, authentication
 * audit). Plain information, no button: the person only needs to know, and to
 * know whom to contact if it was not them. Sent from a no-reply address, so the
 * contact is named rather than "reply to this message".
 */
interface NoticeCopy {
  subject: string
  heading: string
  en: string
  ar: string
}

const contactEmail = (): string => CONTACT.email ?? 'contact@vardenia.com'

function renderNotice(copy: NoticeCopy): AuthEmailContent {
  const text = [copy.heading, '', copy.en, '', '---', '', copy.ar, '', 'Vardenia'].join('\n')
  // The Tourism Magazine design, English then Arabic (2 December 2026).
  const { html } = renderSimpleEmail({
    locale: 'en',
    heading: copy.heading,
    paragraphs: [copy.en, { text: copy.ar, dir: 'rtl' }],
  })
  return { subject: copy.subject, html, text }
}

/** To the account, after its password was changed from the profile page. */
export function passwordChangedEmail(contact = contactEmail()): AuthEmailContent {
  return renderNotice({
    subject: 'Your Vardenia password was changed - تم تغيير كلمة المرور',
    heading: 'Your password was changed',
    en: `The password of your Vardenia account was just changed, and every other device was signed out. If that was you, nothing else is needed. If it was not, contact us right away at ${contact} so we can secure your account.`,
    ar: `تم للتو تغيير كلمة مرور حسابك في فاردينيا، وتم تسجيل الخروج من جميع الأجهزة الأخرى. إذا كنت أنت من قام بذلك، فلا حاجة لأي إجراء. وإن لم تكن أنت، تواصل معنا فوراً على ${contact} لنؤمّن حسابك.`,
  })
}

/** To the old address, after the account's email was changed from the profile page. */
export function emailChangedEmail(newAddress: string, contact = contactEmail()): AuthEmailContent {
  return renderNotice({
    subject: 'Your Vardenia email address was changed - تم تغيير البريد الإلكتروني',
    heading: 'Your email address was changed',
    en: `The email address on your Vardenia account was changed to ${newAddress}, and every other device was signed out. If that was you, nothing else is needed. If it was not, contact us right away at ${contact}: whoever made the change cannot sign in until the new address is confirmed.`,
    ar: `تم تغيير البريد الإلكتروني لحسابك في فاردينيا إلى ${newAddress}، وتم تسجيل الخروج من جميع الأجهزة الأخرى. إذا كنت أنت من قام بذلك، فلا حاجة لأي إجراء. وإن لم تكن أنت، تواصل معنا فوراً على ${contact}، إذ لا يمكن لمن أجرى التغيير تسجيل الدخول قبل تأكيد العنوان الجديد.`,
  })
}
