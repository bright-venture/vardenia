import { describe, expect, it } from 'vitest'
import { SECTIONS } from '@vardenia/core'
import { LOCALES } from '@vardenia/i18n'
import {
  CACHED_SECTION_PATHS,
  CDN_CACHE_LONG_VALUE,
  CDN_CACHE_VALUE,
  LIVE_QUERY_KEYS,
  PREFIXED_LOCALES,
  UNCACHED_SECTION_PATHS,
  cdnCacheHeaders,
} from './cdn-cache'

/**
 * The directory and section pages, kept by the CDN for a few minutes. The
 * paths are written out (next.config cannot import the packages), so these
 * keep them in step with the real lists.
 */
describe('CDN caching of the browsed pages', () => {
  it('covers every section but Weddings, and every prefixed language', () => {
    expect([...CACHED_SECTION_PATHS, ...UNCACHED_SECTION_PATHS].sort()).toEqual(
      SECTIONS.map((s) => s.path).sort(),
    )
    expect([...PREFIXED_LOCALES].sort()).toEqual(LOCALES.filter((l) => l !== 'en').sort())
  })

  it('keeps each address, query included, for minutes and never in the browser', () => {
    const rules = cdnCacheHeaders()
    expect(rules.map((r) => r.source)).toContain('/directory')
    expect(rules.map((r) => r.source)).toContain('/:locale(en|ar|fr|es|pt|ru|zh|hi|bn|ur)/stay')
    const base = rules.filter((r) => !('missing' in r))
    for (const rule of base) {
      const keys = rule.headers.map((h) => h.key)
      expect(keys).toEqual(['Netlify-CDN-Cache-Control', 'Netlify-Vary'])
      expect(rule.headers[1]!.value).toBe('query')
    }
    for (const rule of rules) {
      expect(rule.headers.map((h) => h.key)).not.toContain('Cache-Control')
    }
    expect(CDN_CACHE_VALUE).toMatch(/s-maxage=300/)
  })

  it('serves a saved copy for up to a day unless the address asks about now (14 December 2026)', () => {
    expect(CDN_CACHE_LONG_VALUE).toMatch(/s-maxage=300/)
    expect(CDN_CACHE_LONG_VALUE).toMatch(/stale-while-revalidate=86400/)
    expect([...LIVE_QUERY_KEYS]).toEqual(['open', 'date'])
    const rules = cdnCacheHeaders()
    const long = rules.filter((r) => 'missing' in r)
    // One long rule after each short one, for every path and both address forms.
    expect(long).toHaveLength(rules.length / 2)
    for (const [i, rule] of rules.entries()) {
      if (!('missing' in rule)) {
        expect(rules[i + 1]!.source).toBe(rule.source)
        continue
      }
      expect(rule.missing).toEqual([
        { type: 'query', key: 'open' },
        { type: 'query', key: 'date' },
      ])
      expect(rule.headers).toEqual([
        { key: 'Netlify-CDN-Cache-Control', value: CDN_CACHE_LONG_VALUE },
      ])
    }
  })

  it('never keeps the Weddings page, which shows the signed-in guest (14 December 2026)', () => {
    for (const rule of cdnCacheHeaders()) expect(rule.source).not.toMatch(/weddings/)
  })

  /**
   * English pages reach Netlify as /en/stay, after the proxy's rewrite, and the
   * rules are matched there. Without `en` only the nine other languages were
   * ever cached (16 November 2026).
   */
  it('matches the English pages under the /en address the proxy rewrites them to', () => {
    const sources = cdnCacheHeaders().map((r) => r.source)
    expect(sources).toContain('/stay')
    expect(sources.some((s) => s.startsWith('/:locale(en|') && s.endsWith('/directory'))).toBe(true)
  })

  it('does not reach the account, partner or admin pages', () => {
    const sources = cdnCacheHeaders().map((r) => r.source)
    for (const source of sources) expect(source).not.toMatch(/account|partner|admin|search/)
  })
})
