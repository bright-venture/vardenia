/**
 * The page shape, in one place. A4 portrait for now; set the real book's
 * ratio here and every magazine page follows.
 */
export const PAGE_RATIO = '210 / 297'

export { DESCRIPTION_MAX, NAME_MAX, TAGLINE_MAX } from '@vardenia/core/placement-copy'

/**
 * Trim, then cut to `max` characters (ellipsis included). Counts code points so
 * an emoji or astral character is never split in half.
 */
export function clampText(text: string, max: number): string {
  const trimmed = text.trim()
  const chars = Array.from(trimmed)
  if (chars.length <= max) return trimmed
  return (
    chars
      .slice(0, max - 1)
      .join('')
      .trimEnd() + '\u2026'
  )
}

/** Page height in cqw, derived from PAGE_RATIO ("210 / 297"). */
export const PAGE_HEIGHT = (() => {
  const [w, h] = PAGE_RATIO.split('/').map((n) => Number(n.trim()))
  return (100 * h!) / w!
})()
