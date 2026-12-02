import { emailPalette } from './email-palette'

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

/** Header values must not carry line breaks. */
export const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim()

/** Plain text, with optional direction and an inline link. */
export type EmailParagraph =
  string | { text: string; link?: { href: string; word: string }; dir?: 'ltr' | 'rtl' }

/** A paragraph's HTML: escaped, with its linked word as a real link. */
export function paragraphHtml(p: EmailParagraph, linkColor: string = emailPalette.accent): string {
  if (typeof p === 'string') return escapeHtml(p)
  if (!p.link) return escapeHtml(p.text)
  const at = p.text.indexOf(p.link.word)
  if (at < 0) return escapeHtml(p.text)
  const before = p.text.slice(0, at)
  const after = p.text.slice(at + p.link.word.length)
  return `${escapeHtml(before)}<a href="${escapeHtml(p.link.href)}" style="color:${linkColor};text-decoration:underline;">${escapeHtml(p.link.word)}</a>${escapeHtml(after)}`
}

/** A paragraph's plain text: the sentence as written, then the link's address. */
export function paragraphText(p: EmailParagraph): string {
  if (typeof p === 'string') return p
  return p.link ? `${p.text} ${p.link.href}` : p.text
}
