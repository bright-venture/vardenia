/**
 * Lebanese phone numbers in one shape, so the same sender written four ways is
 * one sender (the Whish payment check compares the sender number and time).
 *
 * Output is the national number with the leading 0: `03123456` for a mobile,
 * `01234567` for a landline, `70123456` stays `70123456` (mobile prefixes 3,
 * 70, 71, 76, 78, 79, 81; landlines 01, 04 to 09). The country prefix, spaces,
 * dashes, dots, brackets and a leading + or 00 are all removed.
 *
 * Returns null when the text is not a Lebanese number at all, so a caller
 * cannot store a guess.
 */
const MOBILE_PREFIX = /^(3|70|71|76|78|79|81)\d+$/
const LANDLINE_PREFIX = /^[14-9]\d+$/

/**
 * What a number copied from Whish, WhatsApp or a phone's contacts carries
 * besides digits (18 December 2026): Arabic and Persian digits, invisible
 * direction marks, and dashes other than the hyphen. Read as the plain
 * number rather than refused.
 */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g
const DASHES = /[\u2010-\u2015\u2212]/g
const westernDigits = (text: string) =>
  text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))

export function normaliseLebanesePhone(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = westernDigits(input.replace(INVISIBLE, '').replace(DASHES, '-')).trim()
  if (!/^[+\d\s().-]+$/.test(raw)) return null
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('961')) {
    digits = digits.slice(3)
    // "+961 03 123 456": the trunk 0 kept after the country code.
    if (digits.startsWith('0')) digits = digits.slice(1)
  } else if (digits.startsWith('0')) digits = digits.slice(1)
  else if (raw.startsWith('+')) return null // a + number from another country

  // National number without the trunk 0: 7 digits (3 + 6) or 8 digits.
  if (MOBILE_PREFIX.test(digits)) {
    const mobile = digits.startsWith('3') ? digits.length === 7 : digits.length === 8
    return mobile ? `0${digits}` : null
  }
  if (LANDLINE_PREFIX.test(digits) && digits.length === 7) return `0${digits}`
  return null
}
