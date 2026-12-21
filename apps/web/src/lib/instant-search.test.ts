import { describe, expect, it } from 'vitest'
import { rankRows, type SearchRow } from './instant-search'

const rows: SearchRow[] = [
  { n: 'Le Gray', h: '/directory/le-gray', p: 'Beirut' },
  {
    n: 'Burger King Baalbek',
    d: 'Burger King',
    h: '/brands/burger-king',
    g: '15',
    p: '2 branches',
  },
  {
    n: 'Burger King Broummana',
    d: 'Burger King',
    h: '/brands/burger-king',
    g: '15',
    p: '2 branches',
  },
  { n: 'Byblos Sur Mer', t: 'A hotel on the old harbour', h: '/directory/byblos-sur-mer' },
  { n: 'مطعم الشاطئ', h: '/directory/beach-restaurant' },
]

describe('rankRows (instant search, 21 December 2026)', () => {
  it('finds a place from the first letters typed', () => {
    expect(rankRows(rows, 'burg').map((row) => row.h)).toContain('/brands/burger-king')
    expect(rankRows(rows, 'byb')[0]?.h).toBe('/directory/byblos-sur-mer')
  })

  it('shows a brand once, however many branches match', () => {
    expect(rankRows(rows, 'burger king').filter((row) => row.g === '15')).toHaveLength(1)
  })

  it('matches the tagline and Arabic, and forgives a typo', () => {
    expect(rankRows(rows, 'harbour')[0]?.h).toBe('/directory/byblos-sur-mer')
    expect(rankRows(rows, 'الشاطىء')[0]?.h).toBe('/directory/beach-restaurant')
    expect(rankRows(rows, 'byblso')[0]?.h).toBe('/directory/byblos-sur-mer')
  })

  it('waits for two letters and caps the list', () => {
    expect(rankRows(rows, 'b')).toEqual([])
    expect(rankRows(rows, '  ')).toEqual([])
    expect(rankRows(rows, 'b u r g e r', 1).length).toBeLessThanOrEqual(1)
  })
})
