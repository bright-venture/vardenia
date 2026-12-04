import type { PageLayout } from '@vardenia/core/page-layouts'

/**
 * Where things sit in each slot of the designers' printed pages (4 December
 * 2026), so a listing is drawn INTO the design instead of a card over it: the
 * owner's photo in the design's photo box, their category, name and
 * description where the design's placeholder words are, and the design's own
 * frame, QR box and "Call to action" left as drawn.
 *
 * Measured from the page images (public/magazine-pages). All eight built-in
 * designs (All Lebanon and the seven regional editions) are drawn on the same
 * blank template, so one table fits them all; a page of a given layout always
 * has the same boxes:
 *
 *  - full page: photo across the top, text below, QR on the right;
 *  - half page: photo right then left, text on the other side, QR under it;
 *  - 1/3: framed rows, photo right, left, right;
 *  - 1/4: four framed cards, photo on top, QR beside the name;
 *  - full spread: text on the left of the first page, the photo across the rest.
 *
 * Every number is a fraction of one page: x of its width (0 to 2 on a
 * spread, counted from the start of its first page, which in the image is
 * always on the left), y of its height.
 */

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface TemplateSlot {
  /** The slot's frame on the page: what "You" rings. */
  card: Box
  /** The design's photo box. */
  photo: Box
  /** Where the text starts (the top of the category's capitals) and how far it may run. */
  text: Box
  /** The placeholder words and lines (CATEGORY, Listing N, Description), painted over. */
  covers: Box[]
  /** The placeholder CATEGORY: the colour the design gives this slot's category. */
  category: Box
}

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0, y0, x1, y1 })
const down = (b: Box, dy: number): Box => box(b.x0, b.y0 + dy, b.x1, b.y1 + dy)
const shift = (s: TemplateSlot, dy: number): TemplateSlot => ({
  card: down(s.card, dy),
  photo: down(s.photo, dy),
  text: down(s.text, dy),
  covers: s.covers.map((c) => down(c, dy)),
  category: down(s.category, dy),
})

/** A 1/4 card: column 0 or 1, row 0 or 1. The QR sits beside the name. */
function quarter(column: 0 | 1, row: 0 | 1): TemplateSlot {
  const dx = column * 0.4508
  const top = [0, 0.4501][row]!
  const cat = 0.2963 + top
  const x = 0.0854 + dx
  const nameEnd = 0.3777 + dx
  const linesEnd = 0.4011 + dx
  const card = box(column ? 0.5157 : 0.0665, 0.0472 + top, column ? 0.933 : 0.4832, 0.4676 + top)
  return {
    card,
    photo: box(column ? 0.536 : 0.088, 0.062 + top, column ? 0.912 : 0.464, 0.27 + top),
    text: box(x, cat, nameEnd, card.y1 - 0.012),
    covers: [
      box(x - 0.005, cat - 0.005, nameEnd, cat + 0.052),
      box(x - 0.005, cat + 0.073, linesEnd + 0.004, cat + 0.141),
    ],
    category: box(x, cat, x + 0.111, cat + 0.0122),
  }
}

const THIRD_FIRST: TemplateSlot = {
  card: box(0.0665, 0.0472, 0.933, 0.3382),
  photo: box(0.529, 0.062, 0.912, 0.323),
  text: box(0.0854, 0.0632, 0.4324, 0.26),
  covers: [box(0.08, 0.058, 0.437, 0.21)],
  category: box(0.0854, 0.0632, 0.1968, 0.0762),
}

export const TEMPLATE_SLOTS: Record<PageLayout, readonly TemplateSlot[]> = {
  'full-page': [
    {
      card: box(0, 0, 1, 0.947),
      photo: box(0, 0, 1, 0.698),
      text: box(0.0854, 0.7235, 0.68, 0.935),
      covers: [box(0.08, 0.718, 0.461, 0.87)],
      category: box(0.0854, 0.7235, 0.1968, 0.7365),
    },
  ],
  'half-page': [
    {
      card: box(0, 0, 1, 0.4532),
      photo: box(0.529, 0, 0.997, 0.426),
      text: box(0.0854, 0.0617, 0.4324, 0.355),
      covers: [box(0.08, 0.056, 0.437, 0.206)],
      category: box(0.0854, 0.0617, 0.1968, 0.0739),
    },
    {
      card: box(0, 0.4547, 1, 0.947),
      photo: box(0, 0.481, 0.5, 0.947),
      text: box(0.5286, 0.4829, 0.8757, 0.84),
      covers: [box(0.523, 0.477, 0.881, 0.628)],
      category: box(0.5286, 0.4829, 0.64, 0.495),
    },
  ],
  'three-third': [
    THIRD_FIRST,
    {
      card: box(0.0665, 0.3542, 0.933, 0.6451),
      photo: box(0.088, 0.368, 0.471, 0.632),
      text: box(0.5286, 0.3709, 0.8757, 0.567),
      covers: [box(0.523, 0.366, 0.881, 0.518)],
      category: box(0.5286, 0.3709, 0.64, 0.3831),
    },
    shift(THIRD_FIRST, 0.6146),
  ],
  'quarter-page': [quarter(0, 0), quarter(1, 0), quarter(0, 1), quarter(1, 1)],
  'full-spread': [
    {
      card: box(0, 0, 2, 1),
      photo: box(0.542, 0, 1.997, 1),
      text: box(0.0854, 0.1188, 0.4562, 0.645),
      covers: [box(0.08, 0.114, 0.461, 0.355)],
      category: box(0.0854, 0.1188, 0.1968, 0.131),
    },
  ],
}

/** The slot at `index` on a page of `layout`, or null past the layout's slots. */
export const templateSlot = (layout: PageLayout, index: number): TemplateSlot | null =>
  TEMPLATE_SLOTS[layout]?.[index] ?? null

/** `inner` as CSS percentages of `outer` (absolute positioning inside it). */
export function placeIn(inner: Box, outer: Box): React.CSSProperties {
  const w = outer.x1 - outer.x0
  const h = outer.y1 - outer.y0
  const pct = (n: number) => `${+(n * 100).toFixed(3)}%`
  return {
    position: 'absolute',
    left: pct((inner.x0 - outer.x0) / w),
    top: pct((inner.y0 - outer.y0) / h),
    width: pct((inner.x1 - inner.x0) / w),
    height: pct((inner.y1 - inner.y0) / h),
  }
}

/** The whole page (or spread) as a box: what a slot's card is placed in. */
export const pageBox = (span: 1 | 2): Box => box(0, 0, span, 1)
