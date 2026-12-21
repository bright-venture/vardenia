import { describe, it, expect } from 'vitest'
import { LOCALES, dirFor } from '@vardenia/i18n'
import { directoryCopy, publicFields } from './directory-public'
import { directoryDemos, isPreviewBusiness } from './review-listing'
import { richTextToPlain } from './plain-text'
import { placeLabel } from './labels'
import { GOVERNORATES } from '@vardenia/core/regions'
import areas from './directory-translations/areas.json'
import content from './directory-copy.json'
import examples from './directory-translations/examples.json'

const input = {
  slug: '',
  name: 'Name',
  qrCode: 32,
  heroImage: { id: 12 },
  gallery: [{ id: 5 }],
  tagline: '',
  description: { root: { direction: 'ltr', children: [{ text: '' }] } },
  seo: { title: '', description: '', noIndex: false },
}

describe('Directory translations', () => {
  it.each(LOCALES)('keeps the public listing, metadata and card in %s', (locale) => {
    const failures: string[] = []
    for (const [slug, source] of Object.entries(content)) {
      const copy = directoryCopy(slug, locale)!
      const page = publicFields({ ...input, slug }, locale)
      const text = richTextToPlain(page.description)
      const card = publicFields({ slug, tagline: '' }, locale)
      const translated = locale !== 'en' && locale !== 'ar'
      if (
        page.slug !== slug ||
        page.name !== source.name ||
        page.qrCode !== input.qrCode ||
        page.heroImage !== input.heroImage ||
        page.gallery !== input.gallery ||
        !text ||
        !card.tagline ||
        !page.seo.title ||
        !page.seo.description ||
        page.tagline !== card.tagline ||
        page.description.root.direction !== dirFor(locale) ||
        page.seo.noIndex !== isPreviewBusiness(page) ||
        (translated &&
          (copy.text.description === source.en.description ||
            page.tagline === source.en.tagline ||
            Boolean(copy.text.note) !== 'note' in source.en ||
            Boolean(copy.text.suggestion) !== 'suggestion' in source.en ||
            copy.text.links.length !== source.en.links.length ||
            copy.text.links.some(
              ([label, url], i) =>
                !label || label === source.en.links[i]?.[0] || url !== source.en.links[i]?.[1],
            ))) ||
        /<unk>|⁇|�|\b(?:XYZ|VNX)\b|&(?:lt|gt|quot);/.test(
          [text, page.tagline, page.seo.title, copy.text.suggestion, copy.text.note].join(' '),
        )
      )
        failures.push(slug)
    }
    expect(failures).toEqual([])
  })
  it('covers the directory areas while keeping the original location keys', () => {
    const locations = GOVERNORATES.flatMap((area) => [area.slug, ...area.cities.map((c) => c.slug)])
    expect(Object.keys(areas).sort()).toEqual([...new Set(locations)].sort())
    expect(placeLabel('south-lebanon', 'sidon', 'en')).toBe('Saida, South')
    expect(placeLabel('south-lebanon', 'sidon', 'fr')).toBe('Saïda, Liban-Sud')
    expect(placeLabel('south-lebanon', 'sidon', 'ur')).toBe('صیدا، جنوبی لبنان')
    expect(placeLabel('beirut', 'beirut', 'ar')).toBe('بيروت')
    expect(placeLabel('beirut', 'beirut', 'zh')).toBe('贝鲁特')
    expect(placeLabel(null, null, 'fr')).toBe('')
  })
  it('only translates the original fictional examples and retains their disclaimers', () => {
    expect(Object.keys(examples.places).sort()).toEqual([...directoryDemos].sort())
    for (const [slug, entry] of Object.entries(examples.places)) {
      for (const locale of LOCALES) {
        const record = {
          ...input,
          slug,
          description: { root: { direction: 'ltr', children: [{ text: entry.source }] } },
        }
        const page = publicFields(record, locale)
        expect(richTextToPlain(page.description)).toBe(
          entry[locale] + ' ' + examples.notices[locale],
        )
        expect(page.description.root.direction).toBe(dirFor(locale))
        expect(isPreviewBusiness(page)).toBe(true)
        expect(page.qrCode).toBe(input.qrCode)
        const revised = { ...input, slug }
        expect(publicFields(revised, locale)).toBe(revised)
      }
    }
  })
  it('keeps reference URLs, ticket amounts, dates and photo credits', () => {
    const digits = (text?: string) =>
      text?.replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 0x660)).replace(/[.,٬\s]/g, '')
    for (const locale of LOCALES) {
      const car = directoryCopy('teleferique', locale)!.text
      expect(car.links.map(([, url]) => url)).toEqual(
        content.teleferique.en.links.map(([, url]) => url),
      )
      expect(digits(car.note)).toContain('700000')
      expect(digits(car.note)).toContain('1100000')
      expect(digits(directoryCopy('bsous-7arir', locale)!.text.note)).toContain('2026')
      const slug = 'saifi-village'
      const doc = publicFields({ ...input, slug, heroImage: { id: content[slug].photoId } }, locale)
      expect(richTextToPlain(doc.description)).toContain('James Whatley')
      expect(richTextToPlain(doc.description)).toContain(
        'https://creativecommons.org/licenses/by/2.0/',
      )
    }
  })
})
