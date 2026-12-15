import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import IssuePage, { generateMetadata } from './(frontend)/[locale]/magazine/issues/[slug]/page'

const slug = 'all-lebanon-2026'
const args = (slug: string, locale = 'en') => ({ params: Promise.resolve({ slug, locale }) })
vi.mock('../lib/issues', () => ({
  findIssueBySlug: async (key: string) =>
    key === 'all-lebanon-2026'
      ? {
          id: 1,
          slug: key,
          issueNumber: 1,
          title: 'All Lebanon',
          pageCount: 200,
          digitalEdition: { url: '/edition.pdf', mimeType: 'application/pdf' },
        }
      : null,
  findListingsInIssue: async () => [],
  findArticlesInIssue: async () => [],
}))
vi.mock('../lib/hidden-pages', () => ({
  hiddenPages: async () => [],
  notFoundIfHidden: async () => {},
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: vi.fn(),
}))
vi.mock('../i18n/routing', () => ({
  getPathname: ({ locale, href }: { locale: string; href: string }) => '/' + locale + href,
  Link: 'a',
}))
vi.mock('../components/ListingGrid', () => ({ ListingGrid: () => null }))
vi.mock('../components/ArticleCard', () => ({ ArticleCard: () => null }))
vi.mock('../components/magazine/MagazineCover', () => ({ MagazineCover: () => null }))
vi.mock('../components/magazine/AllLebanonReader', () => ({
  AllLebanonReader: () => 'static-reader',
}))
vi.mock('../components/magazine/MagazineReader', () => ({
  MagazineReader: ({ src }: { src: string }) => <div>{src}</div>,
}))

describe('published All Lebanon issue', () => {
  it('matches the canonical, the publication and the PDF without duplicating the reader', async () => {
    const meta = await generateMetadata(args(slug))
    expect(meta.alternates?.canonical).toBe('/magazine/issues/all-lebanon-2026')
    expect(meta.description).toContain('200 pages')
    const html = renderToStaticMarkup(await IssuePage(args(slug)))
    expect(html).toContain('/magazine/issues/all-lebanon-2026#issue')
    expect(html).toContain('/read/issue/all-lebanon-2026')
    expect(html).not.toContain('static-reader')
    expect(html).not.toContain('#all-lebanon-edition')
  })

  it('redirects the missing old address to the published issue in the same language', async () => {
    await expect(IssuePage(args('all-lebanon', 'fr'))).rejects.toMatchObject({
      digest: expect.stringContaining('/fr/magazine/issues/all-lebanon-2026;308'),
    })
  })

  it('leaves unrelated missing addresses as 404s', async () => {
    await expect(IssuePage(args('missing'))).rejects.toMatchObject({
      digest: expect.stringContaining('404'),
    })
  })
})
