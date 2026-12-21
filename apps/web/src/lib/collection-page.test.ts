import { describe, expect, it } from 'vitest'
import { collectionPage, checkPageRange, pageHref } from './collection-page'
import { alternatesFor } from './seo'

describe('public collection URLs', () => {
  it.each(['/directory', '/stay', '/magazine/articles'])(
    'keeps %s page one clean and subsequent pages distinct',
    (base) => {
      expect(pageHref(base, 1)).toBe(base)
      const path = pageHref(base, 2)
      expect(path).toBe(`${base}/page/2`)
      expect(collectionPage(base, undefined, { page: '2' }).path).toBe(path)
      expect(collectionPage(base, '2', { page: '4', utm_source: 'link' }).path).toBe(path)
      expect(alternatesFor(path, 'ar')).toMatchObject({
        canonical: '/ar' + path,
        languages: { en: path, ar: '/ar' + path, 'x-default': path },
      })
    },
  )

  it('preserves filters and trip dates without opening a new crawl path', () => {
    const base = '/stay?where=beirut&date=2027-01-01'
    expect(pageHref(base, 1)).toBe(base)
    expect(pageHref(base, 2)).toBe(base + '&page=2')
    expect(collectionPage('/stay', undefined, { where: 'beirut', page: '2' })).toMatchObject({
      page: 2,
      path: '/stay',
      filtered: true,
    })
  })

  it.each(['0', '01', '-3', '1.5', '1e3', 'abc', '999999999'])(
    'rejects malformed page %s',
    (segment) => {
      expect(() => collectionPage('/directory', segment, {})).toThrow(/404/)
    },
  )

  it('keeps empty first pages and rejects duplicate numbers and out-of-range pages', () => {
    expect(() => checkPageRange(1, 0)).not.toThrow()
    expect(() => checkPageRange(2, 2)).not.toThrow()
    expect(() => checkPageRange(3, 2)).toThrow(/404/)
    expect(() => collectionPage('/directory', undefined, { page: ['2', '3'] })).toThrow(/404/)
  })
})
