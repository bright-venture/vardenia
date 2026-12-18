import { PAGE_LAYOUT_LABELS, type PageLayout } from './page-layouts'

export const NAME_MAX = 60
export const TAGLINE_MAX = 90
export const DESCRIPTION_MAX = 600

/** Editorial budgets for the printed text boxes, allowing room for a wrapped name.
 * Keep the website-only listing limit independent of the chosen print size.
 */
export const PRINT_DESCRIPTION_MAX: Record<PageLayout, number> = {
  'full-spread': 600,
  'full-page': 300,
  'half-page': 200,
  'three-third': 120,
  'quarter-page': 80,
}

/** Staff-facing message. The public form translates its own validation errors. */
export function printedDescriptionProblem(layout: PageLayout, text?: string | null) {
  const max = PRINT_DESCRIPTION_MAX[layout]
  return text && text.length > max
    ? `Shorten the printed description to ${max} characters or fewer (${PAGE_LAYOUT_LABELS[layout]}).`
    : null
}
