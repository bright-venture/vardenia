import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/listings', () => ({ findAllListingSlugs: vi.fn(async () => ['chez-nouna']) }))
vi.mock('../lib/articles', () => ({ findAllArticleSlugs: vi.fn(async () => []) }))
vi.mock('../lib/issues', () => ({ findAllIssueSlugs: vi.fn(async () => ['all-lebanon-2026']) }))
vi.mock('../lib/brand-slugs', () => ({ findPublicBrandSlugs: async () => ['sample-brand'] }))
vi.mock('../lib/pages', () => ({ CONTENT_PAGE_SLUGS: [] }))
vi.mock('../lib/hidden-pages', async () => ({
  hiddenPages: async () => [],
  // The real check: pure, no database.
  isHrefHidden: (await import('../lib/hideable-pages')).isHrefHidden,
}))

const { findAllIssueSlugs } = await import('../lib/issues')
const { findAllListingSlugs } = await import('../lib/listings')
const { findAllArticleSlugs } = await import('../lib/articles')
const { default: sitemap } = await import('./sitemap')

/** The sitemap lists the site only once the site asks to be indexed. */
describe('sitemap', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is empty while indexing is off, so no address leaks before launch', async () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', '')
    expect(await sitemap()).toEqual([])
  })

  it('lists the listings once indexing is on', async () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', 'true')
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls.some((url) => url.endsWith('/directory/chez-nouna'))).toBe(true)
  })
})

describe('sitemap SEO signals', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('requests only indexable documents without changing static generation defaults', async () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', 'true')
    await sitemap()
    expect(findAllListingSlugs).toHaveBeenLastCalledWith({ indexableOnly: true })
    expect(findAllIssueSlugs).toHaveBeenLastCalledWith({ indexableOnly: true })
    expect(findAllArticleSlugs).toHaveBeenLastCalledWith({ indexableOnly: true })
  })

  it('omits redirected staff routes and private application forms', async () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', 'true')
    const paths = (await sitemap()).map(({ url }) => new URL(url).pathname)
    expect(paths).toContain('/magazine/issues/all-lebanon-2026')
    expect(paths).toContain('/event-staff')
    for (const path of [
      '/magazine/issues',
      '/event-staff/hostesses',
      '/event-staff/waiters',
      '/magazine-places',
      '/website-listing',
    ]) {
      expect(paths).not.toContain(path)
    }
  })

  it('uses absolute alternates and the same default URL as page metadata', async () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', 'true')
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://example.com/')
    const entries = await sitemap()
    const home = entries.find((entry) => entry.url === 'https://example.com/')!
    expect(home.alternates?.languages?.['x-default']).toBe(home.url)
    const guide = entries.find((entry) => entry.url === 'https://example.com/destinations/byblos')
    for (const path of ['/legal/privacy', '/legal/terms', '/credits', '/brands/sample-brand']) {
      expect(entries.some((entry) => entry.url === `https://example.com${path}`)).toBe(true)
    }
    expect(guide).toBeDefined()
    expect(guide?.alternates).toBeUndefined()
    expect(home.alternates?.languages?.ar).toBe('https://example.com/ar')
    expect(entries.every((entry) => entry.lastModified === undefined)).toBe(true)
  })
})
