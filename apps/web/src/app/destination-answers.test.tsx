import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import BeirutGuide from './(frontend)/[locale]/destinations/beirut/page'
import ByblosGuide from './(frontend)/[locale]/destinations/byblos/page'

vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn() }))
vi.mock('../i18n/routing', () => ({ Link: 'a' }))
vi.mock('../components/editorial/PageHero', () => ({ PageHero: () => null }))
vi.mock('../components/ListingGrid', () => ({ ListingGrid: () => null }))
vi.mock('../lib/hidden-pages', () => ({
  hiddenPages: async () => ['directory', 'magazine-issues'],
}))
vi.mock('../lib/listings', () => ({ findListings: vi.fn() }))
vi.mock('../lib/issues', () => ({ findAllLebanonIssue: vi.fn() }))

describe('public destination answers', () => {
  it.each([
    { city: 'Beirut', Guide: BeirutGuide, other: 'byblos' },
    { city: 'Byblos', Guide: ByblosGuide, other: 'beirut' },
  ])(
    'matches the visible $city answers even when listings are hidden',
    async ({ city, Guide, other }) => {
      const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ locale: 'en' }) }))
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)]
      expect(blocks).toHaveLength(1)
      const block = blocks[0]
      if (!block?.[1]) throw new Error('Missing guide markup')
      const guide = JSON.parse(block[1])
      expect(guide['@type']).toBe('WebPage')
      expect(new URL(guide.url).pathname).toBe('/destinations/' + city.toLowerCase())
      expect(guide.mainEntity).toMatchObject({
        '@type': 'TouristDestination',
        name: city,
        containedInPlace: { name: 'Lebanon' },
      })
      if (city === 'Byblos') expect(guide.mainEntity.alternateName).toBe('Jbeil')
      expect(guide.hasPart).toHaveLength(3)
      const visible = html.replace(block[0], '')
      for (const item of guide.hasPart) {
        expect(item['@type']).toBe('Question')
        expect(item.about['@id']).toBe(guide.mainEntity['@id'])
        expect(visible).toContain('id="' + new URL(item['@id']).hash.slice(1) + '"')
        expect(visible).toContain(renderToStaticMarkup(<>{item.name}</>))
        expect(visible).toContain(renderToStaticMarkup(<>{item.acceptedAnswer.text}</>))
        expect(visible).toContain(
          'href="' + item.acceptedAnswer.citation.replaceAll('&', '&amp;') + '"',
        )
      }
      expect(visible).toContain('href="/destinations/' + other + '"')
      expect(visible).not.toContain('href="/directory')
    },
  )
})
