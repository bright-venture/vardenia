// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PRINT_DESCRIPTION_MAX, NAME_MAX } from '@vardenia/core/placement-copy'
import { PAGE_LAYOUTS, type PageLayout } from '@vardenia/core/page-layouts'
import type { MagazinePage } from '@vardenia/core/magazine-view'
import { MagazinePageView } from './MagazinePageView'
import type { MagazineLabels } from './magazine-labels'
import type { MagazineBusiness } from './types'
import { mergeRegions } from './regions'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const labels: MagazineLabels = {
  listing: (n) => `Listing ${n}`,
  you: 'You',
  page: (p) => `Page ${p}`,
  layout: (l) => `layout:${l}`,
  category: (s) => `cat:${s}`,
  governorate: (s) => `gov:${s}`,
}

const business = (number: number, extra: Partial<MagazineBusiness> = {}): MagazineBusiness => ({
  number,
  name: `Name ${number}`,
  tagline: '',
  category: 'cafe',
  governorate: 'beirut',
  address: 'Hamra',
  hours: 'Mon-Fri 09:00-23:00',
  phone: '01 234 567',
  description: 'A calm place.',
  photoUrl: '/media/x.webp',
  ...extra,
})

const listings = (layout: PageLayout, numbers: number[], span: 1 | 2 = 1): MagazinePage => ({
  page: 4,
  kind: 'listings',
  layout,
  span,
  slots: numbers.map((number, i) => ({ number, position: i + 1 })),
})

let host: HTMLElement
let root: Root
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function draw(
  page: MagazinePage,
  list: MagazineBusiness[] = [],
  over: {
    highlight?: number | null
    region?: string | null
    dir?: 'ltr' | 'rtl'
    imageFor?: ((page: number) => string | null) | null
    draftPhotoLabel?: string
  } = {},
) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <MagazinePageView
        page={page}
        businesses={new Map(list.map((b) => [b.number, b]))}
        regionName={over.region === undefined ? 'Beirut' : over.region}
        highlight={over.highlight ?? null}
        labels={labels}
        dir={over.dir ?? 'ltr'}
        imageFor={over.imageFor ?? null}
        draftPhotoLabel={over.draftPhotoLabel}
      />,
    ),
  )
  return host
}

const numbersOf = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-number]')].map((n) => Number(n.getAttribute('data-number')))

describe('MagazinePageView layouts', () => {
  it.each([
    ['full-spread', [1]],
    ['full-page', [2]],
    ['half-page', [3, 4]],
    ['three-third', [5, 6, 7]],
    ['quarter-page', [8, 9, 10, 11]],
  ] as [PageLayout, number[]][])('%s draws its cards in order', (layout, numbers) => {
    const el = draw(listings(layout, numbers, layout === 'full-spread' ? 2 : 1))
    expect(numbersOf(el)).toEqual(numbers)
  })

  it('draws a full spread twice as wide as a page', () => {
    const el = draw(listings('full-spread', [1], 2))
    const page = el.querySelector('[data-page]') as HTMLElement
    expect(page.getAttribute('data-span')).toBe('2')
    expect(page.style.aspectRatio.replace(/\s/g, '')).toBe('420/297')
  })

  it('draws a free number as a grey box with its number and layout', () => {
    const el = draw(listings('half-page', [3, 4]), [business(4)])
    const free = el.querySelector('[data-number="3"]') as HTMLElement
    expect(free.hasAttribute('data-free')).toBe(true)
    expect(free.textContent).toContain('Listing 3')
    expect(free.textContent).toContain('layout:half-page')
    expect(el.querySelector('[data-number="4"]')?.textContent).toContain('Name 4')
  })

  it('localizes the category, and shows no address, phone or hours (the form collects them only)', () => {
    const el = draw(listings('full-page', [1]), [business(1)])
    expect(el.textContent).toContain('cat:cafe')
    for (const hidden of ['Mon-Fri 09:00-23:00', 'Hamra', '01 234 567']) {
      expect(el.textContent).not.toContain(hidden)
    }
    act(() => root.unmount())
    host.remove()
    const printed = draw(listings('full-page', [1]), [business(1)], {
      imageFor: (p) => `/magazine-pages/test/${p}.webp`,
    })
    expect(printed.querySelector('[data-listing="1"]')?.textContent).toContain('Name 1')
    for (const hidden of ['Mon-Fri 09:00-23:00', 'Hamra', '01 234 567']) {
      expect(printed.textContent).not.toContain(hidden)
    }
    act(() => root.unmount())
    host.remove()
    // The form's own draft, on a page with no designer's artwork: no phone either.
    const draft = draw(listings('full-page', [1]), [business(1)], { draftPhotoLabel: 'Main photo' })
    expect(draft.querySelector('[data-number="1"]')?.textContent).toContain('Name 1')
    for (const hidden of ['Mon-Fri 09:00-23:00', 'Hamra', '01 234 567']) {
      expect(draft.textContent).not.toContain(hidden)
    }
  })

  it('draws a placeholder, not a crash, with no photo and no description', () => {
    const el = draw(listings('full-page', [1]), [business(1, { photoUrl: null, description: '' })])
    expect(el.querySelector('img')).toBeNull()
    expect(el.querySelector('[data-photo-placeholder]')).not.toBeNull()
    expect(el.querySelector('[data-description]')).toBeNull()
  })

  it('uses the photo when there is one', () => {
    const el = draw(listings('full-page', [1]), [business(1)])
    expect(el.querySelector('img')?.getAttribute('src')).toBe('/media/x.webp')
  })

  it('bounds oversized legacy input', () => {
    const el = draw(listings('full-page', [1]), [
      business(1, { name: 'N'.repeat(200), description: 'word '.repeat(2000) }),
    ])
    expect((el.querySelector('h3')?.textContent ?? '').length).toBeLessThanOrEqual(60)
    expect((el.querySelector('[data-description]')?.textContent ?? '').length).toBeLessThanOrEqual(
      600,
    )
  })

  for (const printed of [true, false]) {
    it.each(PAGE_LAYOUTS)(
      `keeps the full title and description in the ${printed ? 'printed' : 'fallback'} %s box`,
      (layout) => {
        const name = 'W'.repeat(NAME_MAX)
        const description = '界'.repeat(PRINT_DESCRIPTION_MAX[layout])
        const el = draw(
          listings(layout, [1], layout === 'full-spread' ? 2 : 1),
          [business(1, { name, description })],
          printed ? { imageFor: () => '/magazine/page.webp' } : {},
        )
        const frame = el.querySelector('[data-copy-frame]')
        expect(frame?.querySelector('h3')?.textContent).toBe(name)
        expect(frame?.querySelector('[data-description]')?.textContent).toBe(description)
        expect(frame?.innerHTML).not.toContain('line-clamp')
      },
    )
  }

  it('highlights only the given number and says "You"', () => {
    const el = draw(listings('half-page', [3, 4]), [business(3), business(4)], { highlight: 4 })
    expect(el.querySelectorAll('[data-you]')).toHaveLength(1)
    expect(el.querySelector('[data-number="4"] [data-you]')).not.toBeNull()
    expect(el.querySelector('[data-number="3"] [data-you]')).toBeNull()
  })

  it('highlights a free number too', () => {
    const el = draw(listings('full-page', [1]), [], { highlight: 1 })
    expect(el.querySelector('[data-number="1"] [data-you]')).not.toBeNull()
  })

  it('shows the footer with page and region, and omits a missing region', () => {
    expect(draw(listings('full-page', [1]), []).querySelector('[data-footer]')?.textContent).toBe(
      'VARDENIA.COM | 4 | BEIRUT',
    )
    act(() => root.unmount())
    host.remove()
    expect(
      draw(listings('full-page', [1]), [], { region: null }).querySelector('[data-footer]')
        ?.textContent,
    ).toBe('VARDENIA.COM | 4')
  })

  it('draws an editorial page with its note, or its number', () => {
    const el = draw({ page: 2, kind: 'editorial', note: 'Welcome to Beirut' })
    expect(el.querySelector('[data-editorial]')?.textContent).toBe('Welcome to Beirut')
    expect(el.querySelector('[data-number]')).toBeNull()
    act(() => root.unmount())
    host.remove()
    expect(
      draw({ page: 2, kind: 'editorial', note: null }).querySelector('[data-editorial]')
        ?.textContent,
    ).toBe('Page 2')
  })
})

describe('MagazinePageView on a printed page', () => {
  const printed = (p: number) => `/magazine-pages/test/${p}.webp`

  it('draws a reserved slot as its listing: photo, category, name, description', () => {
    const el = draw(listings('half-page', [58, 59]), [business(58)], { imageFor: printed })
    expect(el.querySelector('[data-printed] img')?.getAttribute('src')).toBe(printed(4))
    const card = el.querySelector('[data-slot="58"] [data-listing="58"]')!
    expect(card.querySelector('[data-photo]')?.getAttribute('src')).toBe('/media/x.webp')
    expect(card.textContent).toContain('cat:cafe')
    expect(card.querySelector('h3')?.textContent).toBe('Name 58')
    expect(card.querySelector('[data-description]')?.textContent).toBe('A calm place.')
    // A free slot shows the design as it is.
    expect(el.querySelector('[data-slot="59"]')?.children).toHaveLength(0)
  })

  it("puts the photo in the design's photo box: right then left on a half page", () => {
    const el = draw(listings('half-page', [58, 59]), [business(58), business(59)], {
      imageFor: printed,
    })
    const left = (n: number) =>
      parseFloat(
        el.querySelector<HTMLElement>(`[data-listing="${n}"] [data-photo-box]`)!.style.left,
      )
    expect(left(58)).toBeGreaterThan(50)
    expect(left(59)).toBe(0)
    // Each slot sits on its own half of the page.
    const top = (n: number) =>
      parseFloat(el.querySelector<HTMLElement>(`[data-slot="${n}"]`)!.style.top)
    expect(top(58)).toBe(0)
    expect(top(59)).toBeGreaterThan(45)
  })

  it("leaves the design's frame and QR box: covers only the placeholder words", () => {
    const el = draw(listings('quarter-page', [8, 9, 10, 11]), [business(9)], {
      imageFor: printed,
    })
    const card = el.querySelector('[data-listing="9"]')!
    // Two patches of paper (category and name; description), not a card over the slot.
    expect(card.querySelectorAll('[aria-hidden]').length).toBeGreaterThanOrEqual(2)
    expect(el.querySelector('[data-number]')).toBeNull()
    // The second card of the top row.
    const slot = el.querySelector<HTMLElement>('[data-slot="9"]')!
    expect(parseFloat(slot.style.left)).toBeGreaterThan(50)
    expect(parseFloat(slot.style.top)).toBeLessThan(10)
  })

  it('hides a listing until the page image is read, so no placeholder word shows through', () => {
    const el = draw(listings('full-page', [1]), [business(1)], { imageFor: printed })
    expect(el.querySelector<HTMLElement>('[data-listing="1"]')!.style.opacity).toBe('0')
  })

  it("draws the owner's draft into the design too, with Main photo on the empty box", () => {
    const el = draw(listings('three-third', [5, 6, 7]), [business(6, { photoUrl: null })], {
      imageFor: printed,
      highlight: 6,
      draftPhotoLabel: 'Main photo',
    })
    const mine = el.querySelector('[data-you]')!
    expect(mine.getAttribute('data-slot')).toBe('6')
    expect(mine.querySelector('[data-listing="6"] h3')?.textContent).toBe('Name 6')
    expect(mine.querySelector('[data-photo-placeholder]')?.textContent).toBe('Main photo')
    // Not the site's own card.
    expect(el.querySelector('article')).toBeNull()
  })

  it('draws a spread across both pages, its text on the first', () => {
    const el = draw(listings('full-spread', [57], 2), [business(57)], { imageFor: printed })
    expect(el.querySelectorAll('[data-printed] > img')).toHaveLength(2)
    const slot = el.querySelector<HTMLElement>('[data-slot="57"]')!
    expect(slot.style.width).toBe('100%')
  })

  it("rings the reader's slot: You over their listing, or alone on a free slot", () => {
    const mine = draw(listings('quarter-page', [8, 9, 10, 11]), [business(9)], {
      imageFor: printed,
      highlight: 9,
    })
    expect(mine.querySelector('[data-you]')?.getAttribute('data-slot')).toBe('9')
    expect(mine.querySelector('[data-you] [data-listing="9"]')).not.toBeNull()
    expect(mine.querySelector('[data-you]')?.textContent).toContain('You')
    act(() => root.unmount())
    host.remove()
    const free = draw(listings('quarter-page', [8, 9, 10, 11]), [], {
      imageFor: printed,
      highlight: 10,
    })
    expect(free.querySelector('[data-you]')?.textContent).toBe('You')
    expect(free.querySelector('[data-listing]')).toBeNull()
  })
})

describe('mergeRegions', () => {
  it('merges a governorate repeated per city block into its first..last page', () => {
    expect(
      mergeRegions([
        { governorate: 'beirut', firstPage: 4, lastPage: 6 },
        { governorate: 'beirut', firstPage: 7, lastPage: 9 },
        { governorate: 'metn', firstPage: 10, lastPage: 12 },
      ]),
    ).toEqual([
      { governorate: 'beirut', firstPage: 4, lastPage: 9 },
      { governorate: 'metn', firstPage: 10, lastPage: 12 },
    ])
  })
})
