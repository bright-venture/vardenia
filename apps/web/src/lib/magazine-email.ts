import { dirFor } from '@vardenia/i18n'
import { colors } from '@vardenia/tokens'

import { CONTACT } from './contact'
import {
  escapeHtml,
  oneLine,
  paragraphHtml,
  paragraphText,
  type EmailParagraph,
} from './email-content'
import { emailPalette } from './email-palette'

/**
 * Every site language (2 December 2026: booking, attendance and account emails
 * use this layout too). Arabic and Urdu read right to left (dirFor).
 */
export type MagazineEmailLocale = 'en' | 'ar'

/** "The Vardenia team" in each site language; English for any other. */
const CLOSING: Record<string, string> = {
  en: 'The Vardenia team',
  ar: 'فريق فارديينيا',
  fr: "L'équipe Vardenia",
  es: 'El equipo de Vardenia',
  pt: 'A equipe Vardenia',
  ru: 'Команда Vardenia',
  zh: 'Vardenia 团队',
  hi: 'Vardenia टीम',
  bn: 'Vardenia টিম',
  ur: 'Vardenia ٹیم',
}

export interface EmailHighlight {
  label: string
  value: string
  note?: string
  amount?: boolean
}

interface MagazineEmailCopy {
  /** Any site language (the payment emails use en and ar). */
  locale: string
  origin: string
  heading: string
  intro: EmailParagraph[]
  highlights?: EmailHighlight[]
  paragraphs?: EmailParagraph[]
  action?: { href: string; label: string }
  details?: { heading: string; rows: [string, string][]; placement?: string[] }
  followup?: { heading?: string; paragraphs: EmailParagraph[] }
  internal?: boolean
}

const e = escapeHtml
const sans = 'Arial,Helvetica,sans-serif'
const table = 'width:100%;border-collapse:collapse;'
const { paper, blueTint, rule } = colors.email

/**
 * Where an email's images load from (2 December 2026): the live site, whatever
 * environment sends the email. A mail app downloads them itself, and it cannot
 * reach localhost (a test from a computer) or staging (password protected), so
 * those emails showed a broken logo. The files are the same everywhere.
 * EMAIL_ASSET_ORIGIN overrides it (a different public host); links in the
 * email still use the sending site's own address.
 */
export function emailAssetOrigin(
  value: string | undefined = process.env.EMAIL_ASSET_ORIGIN,
): string {
  try {
    return value?.trim() ? new URL(value.trim()).origin : 'https://vardenia.com'
  } catch {
    return 'https://vardenia.com'
  }
}

export const magazineGreeting = (name: string, locale: MagazineEmailLocale) =>
  locale === 'ar' ? `${name}،` : `Dear ${oneLine(name) || 'applicant'},`

export const reservationDetailsHeading = (locale: MagazineEmailLocale) =>
  locale === 'ar' ? 'تفاصيل الحجز' : 'Reservation details'

/** The magazine masthead, payment panel, detail table, and signature for HTML and plain text. */
export function renderMagazineEmail(copy: MagazineEmailCopy): { html: string; text: string } {
  const { locale, highlights, details, action, followup } = copy
  const dir = dirFor(locale as never)
  const align = dir === 'rtl' ? 'right' : 'left'
  const endAlign = dir === 'rtl' ? 'left' : 'right'
  const logo = `${emailAssetOrigin()}/brand/tourism-magazine-wordmark.png`
  const logoAlt = locale === 'ar' ? 'مجلة فارديينيا السياحية' : 'Vardenia Tourism Magazine'
  const closing = CLOSING[locale] ?? 'The Vardenia team'
  const paragraph = (p: EmailParagraph) => {
    const paragraphDir = typeof p === 'string' ? undefined : p.dir
    const paragraphAlign = paragraphDir === 'rtl' ? 'right' : 'left'
    return `<p${paragraphDir ? ` dir="${paragraphDir}" align="${paragraphAlign}"` : ''} style="margin:0 0 10px;font-size:15px;line-height:1.55;">${paragraphHtml(p, emailPalette.strong)}</p>`
  }
  const paragraphsHtml = (paragraphs: EmailParagraph[]) => paragraphs.map(paragraph).join('\n')
  const section = (body: string, padding: string) =>
    `<tr><td align="${align}" style="padding:${padding};">${body}</td></tr>`

  const summary = highlights?.length
    ? `<table role="presentation" dir="${dir}" width="100%" style="${table}background-color:${blueTint};border:1px solid ${rule};color:${emailPalette.strong};">
        <tr>${highlights
          .map(
            ({ label, value, note, amount }, index) => `
          <td align="${align}" valign="top"${index === 0 && highlights.length > 1 ? ' width="42%"' : ''} style="padding:14px 12px;${index > 0 ? `border-${align}:1px solid ${rule};` : ''}">
            <p style="margin:0 0 4px;font-size:13px;line-height:1.35;font-weight:bold;color:${emailPalette.body};">${e(label)}</p>
            <p style="margin:0${note ? ' 0 3px' : ''};font-size:${amount ? 26 : 16}px;line-height:1.2;font-weight:bold;">${amount ? `<span dir="ltr">${e(value)}</span>` : e(value)}</p>
            ${note ? `<p style="margin:0;font-size:13px;line-height:1.35;">${e(note)}</p>` : ''}
          </td>`,
          )
          .join('\n')}
        </tr>
      </table>`
    : ''

  const button = action
    ? `<table role="presentation" dir="${dir}" style="border-collapse:collapse;"><tr><td align="center" bgcolor="${emailPalette.buttonBg}" style="mso-padding-alt:12px 16px;">
        <a href="${e(action.href)}" style="display:inline-block;padding:12px 16px;font-family:${sans};font-size:14px;font-weight:bold;line-height:20px;color:${paper};text-decoration:none;">${e(action.label)}</a>
      </td></tr></table>`
    : ''

  const rows =
    details?.rows
      .map(([label, value], index) => {
        const cell = `padding:8px 12px;border-top:1px solid ${rule};background-color:${index % 2 === 0 ? blueTint : paper};`
        return `<tr><th scope="row" align="${align}" style="${cell}text-align:${align};font-weight:normal;color:${emailPalette.body};">${e(label)}</th><td align="${endAlign}" style="${cell}color:${emailPalette.strong};"><strong dir="auto">${e(value)}</strong></td></tr>`
      })
      .join('\n') ?? ''

  const detailTable = details
    ? `<h2 style="margin:0;padding:9px 12px;background-color:${emailPalette.strong};color:${paper};font-size:15px;font-weight:bold;line-height:1.4;">${e(details.heading)}</h2>
      <table dir="${dir}" width="100%" style="${table}border:1px solid ${rule};font-size:14px;line-height:1.5;">
        ${(details.placement ?? []).map((line) => `<tr><td colspan="2" style="padding:8px 12px;border-top:1px solid ${rule};">${e(line)}</td></tr>`).join('\n')}
        ${rows}
      </table>`
    : ''

  const afterDetails = followup
    ? `${followup.heading ? `<h2 style="margin:0 0 8px;font-size:17px;font-weight:bold;line-height:1.3;color:${emailPalette.strong};">${e(followup.heading)}</h2>` : ''}
       ${paragraphsHtml(followup.paragraphs)}`
    : ''

  const signature = copy.internal
    ? ''
    : `<p style="margin:0;font-size:15px;line-height:1.5;font-weight:bold;color:${emailPalette.strong};">${e(closing)}</p>
    ${CONTACT.email ? `<p style="margin:2px 0 0;font-size:14px;line-height:1.5;"><a dir="ltr" href="mailto:${e(CONTACT.email)}" style="color:${emailPalette.strong};">${e(CONTACT.email)}</a></p>` : ''}`

  const html = `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:${blueTint};">
  <table role="presentation" lang="${locale}" dir="${dir}" width="100%" style="${table}background-color:${blueTint};">
    <tr><td align="center" style="padding:16px 8px;">
      <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
      <table role="presentation" dir="${dir}" width="100%" style="${table}max-width:600px;background-color:${paper};font-family:${sans};color:${emailPalette.body};text-align:${align};overflow-wrap:anywhere;border-bottom:4px solid ${emailPalette.strong};">
        <tr><td align="${align}" style="padding:24px 24px 16px;border-bottom:1px solid ${rule};color:${emailPalette.strong};">
          <p align="center" style="margin:0;text-align:center;">
            <img src="${e(logo)}" alt="${logoAlt}" width="156" height="40" style="display:inline-block;width:156px;max-width:100%;height:auto;vertical-align:top;border:0;font-family:${sans};font-size:14px;color:${emailPalette.strong};">
          </p>
          <h1 style="margin:16px 0 0;font-size:26px;font-weight:normal;line-height:1.2;">${e(copy.heading)}</h1>
        </td></tr>
        ${section(paragraphsHtml(copy.intro), '20px 24px 0')}
        ${summary ? section(summary, '4px 24px 0') : ''}
        ${copy.paragraphs?.length || button ? section(`${paragraphsHtml(copy.paragraphs ?? [])}${button}`, summary ? '16px 24px 20px' : '4px 24px 20px') : ''}
        ${detailTable ? section(detailTable, `0 24px ${afterDetails ? 0 : 20}px`) : ''}
        ${afterDetails ? section(afterDetails, detailTable ? '20px 24px 12px' : '0 24px 12px') : ''}
        ${signature ? `<tr><td align="${align}" style="padding:14px 24px 18px;border-top:1px solid ${rule};">${signature}</td></tr>` : ''}
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`

  const blocks = [
    ['Vardenia', copy.heading],
    copy.intro.map(paragraphText),
    highlights?.map(({ label, value, note }) => `${label}: ${value}${note ? `, ${note}` : ''}`),
    copy.paragraphs?.map(paragraphText),
    action && [`${action.label}: ${action.href}`],
    details && [
      details.heading,
      ...(details.placement ?? []),
      ...details.rows.map((row) => row.join(': ')),
    ],
    followup && [
      ...(followup.heading ? [followup.heading] : []),
      ...followup.paragraphs.map(paragraphText),
    ],
    copy.internal ? undefined : [closing, ...(CONTACT.email ? [CONTACT.email] : [])],
  ]
  const text = blocks.flatMap((block) => (block?.length ? [block.join('\n')] : [])).join('\n\n')

  return { html, text }
}

/** "Details" over a simple email's table, in each site language. */
const DETAILS: Record<string, string> = {
  en: 'Details',
  ar: 'التفاصيل',
  fr: 'Détails',
  es: 'Detalles',
  pt: 'Detalhes',
  ru: 'Подробности',
  zh: '详情',
  hi: 'विवरण',
  bn: 'বিবরণ',
  ur: 'تفصیلات',
}

/** The site's address for the wordmark, from NEXT_PUBLIC_SITE_URL (as lib/auth-email siteOrigin). */
export function emailOrigin(value: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  try {
    return new URL(value ?? 'http://localhost:3000').origin
  } catch {
    return 'http://localhost:3000'
  }
}

/**
 * Every other email in the same design (2 December 2026): booking, attendance,
 * statements, account, event staff, guest questions and the team alerts. A
 * heading, paragraphs, an optional table and button, and the Vardenia
 * signature (none for an internal alert). The first paragraph is the greeting.
 */
export function renderSimpleEmail(opts: {
  locale: string
  heading: string
  paragraphs: EmailParagraph[]
  rows?: [string, string][]
  rowsHeading?: string
  highlights?: EmailHighlight[]
  link?: { href: string; label: string }
  /** Paragraphs after the table (a closing line, what happens next). */
  after?: EmailParagraph[]
  internal?: boolean
  origin?: string
}): { html: string; text: string } {
  const [first, ...rest] = opts.paragraphs
  return renderMagazineEmail({
    locale: opts.locale,
    origin: opts.origin ?? emailOrigin(),
    heading: opts.heading,
    intro: first === undefined ? [] : [first],
    highlights: opts.highlights,
    paragraphs: rest,
    action: opts.link,
    details: opts.rows?.length
      ? { heading: opts.rowsHeading ?? DETAILS[opts.locale] ?? 'Details', rows: opts.rows }
      : undefined,
    followup: opts.after?.length ? { paragraphs: opts.after } : undefined,
    internal: opts.internal,
  })
}
