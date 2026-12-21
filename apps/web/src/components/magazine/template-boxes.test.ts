import { describe, expect, it } from 'vitest'
import { LAYOUT_SHAPE, type PageLayout } from '@vardenia/core/page-layouts'
import { TEMPLATE_SLOTS, placeIn, templateSlot, type Box } from './template-boxes'
import { PRINT_DESCRIPTION_MAX } from '@vardenia/core/placement-copy'

/** The designers' slot boxes (4 December 2026), measured from the page images. */

const inside = (inner: Box, outer: Box) =>
  inner.x0 >= outer.x0 - 1e-9 &&
  inner.x1 <= outer.x1 + 1e-9 &&
  inner.y0 >= outer.y0 - 1e-9 &&
  inner.y1 <= outer.y1 + 1e-9
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

const layouts = Object.keys(TEMPLATE_SLOTS) as PageLayout[]

describe('TEMPLATE_SLOTS', () => {
  it.each(layouts)('%s has a box for each of its slots', (layout) => {
    expect(TEMPLATE_SLOTS[layout]).toHaveLength(LAYOUT_SHAPE[layout].slots)
    expect(templateSlot(layout, LAYOUT_SHAPE[layout].slots)).toBeNull()
  })

  it.each(layouts)('%s: photo, text and covers sit in their own slot, apart', (layout) => {
    const slots = TEMPLATE_SLOTS[layout]
    for (const slot of slots) {
      expect(inside(slot.photo, slot.card)).toBe(true)
      expect(inside(slot.text, slot.card)).toBe(true)
      expect(inside(slot.category, slot.text)).toBe(true)
      for (const cover of slot.covers) expect(inside(cover, slot.card)).toBe(true)
      // The words never go over the photo.
      expect(overlap(slot.text, slot.photo)).toBe(false)
    }
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        expect(overlap(slots[i]!.card, slots[j]!.card)).toBe(false)
      }
    }
  })

  it('zigzags like the design: half page right then left, 1/3 right, left, right', () => {
    const side = (layout: PageLayout) =>
      TEMPLATE_SLOTS[layout].map((s) => (s.photo.x0 > 0.3 ? 'right' : 'left'))
    expect(side('half-page')).toEqual(['right', 'left'])
    expect(side('three-third')).toEqual(['right', 'left', 'right'])
  })

  it('places a box in percentages of its frame', () => {
    expect(placeIn({ x0: 0.5, y0: 0.25, x1: 1, y1: 0.5 }, { x0: 0, y0: 0, x1: 1, y1: 1 })).toEqual({
      position: 'absolute',
      left: '50%',
      top: '25%',
      width: '50%',
      height: '25%',
    })
  })

  it('reserves larger budgets for larger text boxes', () => {
    const area = (layout: PageLayout) => {
      const { x0, x1, y0, y1 } = TEMPLATE_SLOTS[layout][0]!.text
      return (x1 - x0) * (y1 - y0)
    }
    expect([...layouts].sort((a, b) => area(a) - area(b))).toEqual(
      [...layouts].sort((a, b) => PRINT_DESCRIPTION_MAX[a] - PRINT_DESCRIPTION_MAX[b]),
    )
  })
})
