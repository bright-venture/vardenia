import { LOCALES } from '@vardenia/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONTENT_PAGE_SLUGS } from './pages'
import { localizedPath } from './seo'
import { standingPageMetadata } from './standing-page-seo'

describe('standing page metadata', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each(LOCALES)('uses distinct search and sharing copy for each page in %s', (locale) => {
    const titles = new Set()
    const descriptions = new Set()
    for (const slug of CONTENT_PAGE_SLUGS) {
      const meta = standingPageMetadata(slug, locale)
      const title = meta.openGraph?.title
      const url = localizedPath(`/${slug}`, locale)
      expect(title).toBeTruthy()
      expect(meta.description).toBeTruthy()
      expect(meta.title).toEqual(slug === 'about' ? { absolute: title } : title)
      expect(meta.twitter?.title).toBe(title)
      expect(meta.twitter?.description).toBe(meta.description)
      expect(meta.openGraph?.description).toBe(meta.description)
      expect(meta.openGraph?.url).toBe(url)
      expect(meta.alternates?.canonical).toBe(url)
      expect(meta.alternates?.languages?.[locale]).toBe(url)
      expect(meta.alternates?.languages?.['x-default']).toBe(`/${slug}`)
      titles.add(title)
      descriptions.add(meta.description)
    }
    expect(titles.size).toBe(CONTENT_PAGE_SLUGS.length)
    expect(descriptions.size).toBe(CONTENT_PAGE_SLUGS.length)
  })

  it('respects the site indexing switch', () => {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', '')
    expect(standingPageMetadata('about', 'fr').robots).toEqual({ index: false, follow: false })
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEX', 'true')
    expect(standingPageMetadata('about', 'fr').robots).toBeUndefined()
  })
})
