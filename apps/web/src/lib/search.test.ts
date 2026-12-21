import { describe, expect, it } from 'vitest'
import { normaliseQuery, rankByScore } from './search'

/**
 * The query goes into a SQL `LIKE`, so what it is allowed to contain is the part
 * worth testing. Payload parameterises the value, so this is not about
 * injection - it is about `%` quietly matching everything, and about not running
 * a query for one letter across the whole catalogue.
 */

describe('normaliseQuery', () => {
  it('keeps an ordinary search', () => {
    expect(normaliseQuery('byblos')).toBe('byblos')
    expect(normaliseQuery('Le Gray')).toBe('Le Gray')
  })

  it('trims and collapses whitespace', () => {
    expect(normaliseQuery('  beach   club  ')).toBe('beach club')
    expect(normaliseQuery('\n\tmzaar\n')).toBe('mzaar')
  })

  /**
   * `%` and `_` are wildcards in LIKE. Left in, a search for "100%" matches
   * every row in the table and reads as though the site cannot search.
   */
  it('strips SQL wildcards rather than searching for everything', () => {
    expect(normaliseQuery('100%')).toBe('100')
    expect(normaliseQuery('%%%')).toBeNull()
    expect(normaliseQuery('a_b')).toBe('a b')
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty string', ''],
    ['only spaces', '     '],
    ['a single letter', 'a'],
  ])('returns null for %s', (_name, value) => {
    expect(normaliseQuery(value)).toBeNull()
  })

  it('accepts two letters, which is the shortest useful search', () => {
    expect(normaliseQuery('ba')).toBe('ba')
  })

  /** Bounded so a very long string cannot be pushed into the query. */
  it('caps the length', () => {
    const long = 'a'.repeat(500)
    expect(normaliseQuery(long)?.length).toBe(80)
  })

  it('does not mangle Arabic', () => {
    expect(normaliseQuery('  بيروت  ')).toBe('بيروت')
  })
})

/**
 * A brand shows once in search, as on Eat & Drink (21 December 2026): its best
 * matching branch stands for it (the page then shows it as the brand card), and
 * the count and pages leave the other branches out.
 */
describe('rankByScore by brand', () => {
  const docs = [
    { id: 1, name: 'Burger King Baalbek', brand: 15 },
    { id: 2, name: 'Burger King Broummana', brand: 15 },
    { id: 3, name: 'Burger Hub', brand: null },
  ]
  const fields = (doc: { name: string }) => [doc.name]

  it('keeps one listing per brand, the best match, before paging', () => {
    const ranked = rankByScore(docs, 'burger king broummana', fields, 12, 1, (doc) =>
      doc.brand === null ? null : String(doc.brand),
    )
    expect(ranked.docs.map((doc) => doc.id)).toEqual([2])
    const all = rankByScore(docs, 'burger', fields, 12, 1, (doc) =>
      doc.brand === null ? null : String(doc.brand),
    )
    expect(all.docs.filter((doc) => doc.brand === 15)).toHaveLength(1)
    expect(all.totalDocs).toBe(all.docs.length)
  })

  it('keeps every listing without a grouping', () => {
    expect(rankByScore(docs, 'burger', fields, 12, 1).docs.length).toBeGreaterThan(
      rankByScore(docs, 'burger', fields, 12, 1, (doc) =>
        doc.brand === null ? null : String(doc.brand),
      ).docs.length,
    )
  })
})
