import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import SearchPage from './(frontend)/[locale]/search/page'

vi.mock('../lib/search', () => ({
  normaliseSearchPage: () => 1,
  search: async ({ q }: { q: string }) => ({
    query: q,
    total: 0,
    listings: { totalDocs: 0 },
    articles: { totalDocs: 0 },
  }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, params?: { count: number }) =>
    params ? String(params.count) + ' results' : key,
  setRequestLocale: vi.fn(),
}))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('../i18n/routing', () => ({
  Link: 'a',
  getPathname: ({ locale, href }: { locale: string; href: string }) => '/' + locale + href,
  // The search box's instant results (components/InstantSearch).
  useRouter: () => ({ push: () => undefined }),
}))
vi.mock('../components/editorial/PageHero', () => ({ PageHero: () => null }))
vi.mock('../components/ListingGrid', () => ({ ListingGrid: () => null }))
vi.mock('../components/ArticleCard', () => ({ ArticleCard: () => null }))
vi.mock('./(frontend)/[locale]/search/SearchPagination', () => ({ SearchPagination: () => null }))

async function render(q: string, locale = 'en') {
  return renderToStaticMarkup(
    await SearchPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({ q }) }),
  )
}

describe('destination guide search', () => {
  it.each([
    ['Byblos', 'byblos'],
    ['Jbeil guide', 'byblos'],
    ['Jbail', 'byblos'],
    ['BEIRUT travel guide', 'beirut'],
  ])('counts and shows the %s guide even without other results', async (q, slug) => {
    const html = await render(q)
    expect(html).toContain('href="/destinations/' + slug + '"')
    expect(html).toContain('1 results')
    expect(html).not.toContain('noResultsFor')
    expect(html).not.toContain('hidden=""')
  })

  it('keeps the fallback and localized search link when the guide is unavailable', async () => {
    const html = await render('Beirut', 'ar')
    expect(html).toContain('action="/ar/search"')
    expect(html).toContain('noResultsFor')
    expect(html).not.toContain('/destinations/')
  })
})
