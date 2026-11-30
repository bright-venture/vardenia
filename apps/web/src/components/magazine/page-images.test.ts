import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { MagazinePage } from '@vardenia/core/magazine-view'
import { DESIGNS, designFor, designPage, pageImagesFor, pageSignature } from './page-images'

const LAYOUT = {
  F: 'full-page',
  H: 'half-page',
  T: 'three-third',
  Q: 'quarter-page',
  S: 'full-spread',
} as const

/** Pages as the viewer's data gives them, from the letters of a shape. */
function pagesOf(shape: string): MagazinePage[] {
  const pages: MagazinePage[] = []
  for (let i = 0; i < shape.length; i++) {
    const letter = shape[i] as string
    const page = i + 1
    if (letter === 's') continue // the second page of a spread
    if (letter === '-') pages.push({ page, kind: 'editorial', note: null })
    else {
      const layout = LAYOUT[letter as keyof typeof LAYOUT]
      pages.push({ page, kind: 'listings', layout, span: letter === 'S' ? 2 : 1, slots: [] })
    }
  }
  return pages
}

const allLebanon = DESIGNS.find((d) => d.folder === 'all-lebanon')!
const keserwan = DESIGNS.find((d) => d.folder === 'keserwan')!
const metn = DESIGNS.find((d) => d.folder === 'metn')!
const north = DESIGNS.find((d) => d.folder === 'north')!
const south = DESIGNS.find((d) => d.folder === 'south')!
const chouf = DESIGNS.find((d) => d.folder === 'chouf')!
const beqaa = DESIGNS.find((d) => d.folder === 'beqaa')!
const beirut = DESIGNS.find((d) => d.folder === 'beirut')!

describe('built-in designs', () => {
  it.each(DESIGNS.map((d) => [d.folder, d] as const))(
    '%s: has a shape of known letters, a spread always on two pages, and every page image',
    (_folder, design) => {
      expect(design.shape).toMatch(/^[-FHTQSs]+$/)
      expect(design.shape.replace(/Ss/g, '')).not.toMatch(/[Ss]/)
      for (let page = 1; page <= design.shape.length; page++) {
        const file = new URL(`../../../public${designPage(design, page)}`, import.meta.url)
        expect(existsSync(file), `page ${page}`).toBe(true)
      }
    },
  )

  it('has no two designs for the same shape', () => {
    const shapes = DESIGNS.map((d) => d.shape)
    expect(new Set(shapes).size).toBe(shapes.length)
  })

  it('keeps the All Lebanon design at 200 pages', () => {
    expect(allLebanon.shape).toHaveLength(200)
    expect(designPage(allLebanon, 1)).toBe('/magazine-pages/all-lebanon/001.webp')
    expect(designPage(allLebanon, 200)).toBe('/magazine-pages/all-lebanon/200.webp')
    expect(designPage(allLebanon, 0)).toBeNull()
    expect(designPage(allLebanon, 201)).toBeNull()
  })
})

const SLOTS_PER_PAGE: Record<string, number> = { F: 1, S: 1, H: 2, T: 3, Q: 4 }

describe.each([
  ['Keserwan', () => keserwan, 100, 200, 40],
  ['Metn', () => metn, 100, 200, 60],
  ['North', () => north, 100, 200, 50],
  ['South', () => south, 72, 148, 30],
  ['Chouf', () => chouf, 100, 200, 45],
  ['Beqaa', () => beqaa, 100, 200, 70],
  ['Beirut', () => beirut, 100, 200, 50],
] as const)('the %s design', (_name, get, pageCount, listings, page) => {
  it('has its pages and listings, cover and back cover without listings', () => {
    const design = get()
    expect(design.shape).toHaveLength(pageCount)
    const slots = [...design.shape].reduce((n, c) => n + (SLOTS_PER_PAGE[c] ?? 0), 0)
    expect(slots).toBe(listings)
    expect(design.shape[0]).toBe('-')
    expect(design.shape[pageCount - 1]).toBe('-')
    expect(designFor(pagesOf(design.shape))).toBe(design)
    expect(pageImagesFor(pagesOf(design.shape))?.(page)).toBe(
      `/magazine-pages/${design.folder}/0${page}.webp`,
    )
  })
})

describe('matching a template to a design', () => {
  it('writes the pages of an issue in the same letters as a design', () => {
    expect(pageSignature(pagesOf(allLebanon.shape))).toBe(allLebanon.shape)
  })

  it('finds the design by the shape of the pages alone', () => {
    expect(designFor(pagesOf(allLebanon.shape))).toBe(allLebanon)
    expect(pageImagesFor(pagesOf(allLebanon.shape))?.(66)).toBe(
      '/magazine-pages/all-lebanon/066.webp',
    )
  })

  it('finds no design for a template with fewer or more pages', () => {
    expect(designFor(pagesOf(allLebanon.shape.slice(0, 199)))).toBeNull()
    expect(designFor(pagesOf(allLebanon.shape + '-'))).toBeNull()
    expect(designFor(pagesOf('FHQT'))).toBeNull()
    expect(pageImagesFor([])).toBeNull()
  })

  it('finds no design when one page has a different layout, even at the same length', () => {
    const changed = allLebanon.shape.replace('FFF', 'FFH') // page 10: full page -> half page
    expect(changed).toHaveLength(200)
    expect(designFor(pagesOf(changed))).toBeNull()
  })
})
