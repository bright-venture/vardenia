import { describe, expect, it } from 'vitest'
import { listingScores, prepareListing, type SearchRow } from './directory-search'
import { directoryCopy } from './directory-public'
import content from './directory-copy.json'

function row(id: number, slug: string, overrides: Partial<SearchRow> = {}): SearchRow {
  return {
    id,
    slug,
    name: 'Unpublished spelling',
    tagline: 'Private notes',
    category: 'food-and-beverage',
    subcategories: ['restaurants'],
    governorate: 'keserwan',
    ...overrides,
  }
}
const rows = [
  row(1, 'al-captain'),
  row(2, 'ahwet-souk', { subcategories: ['cafes'] }),
  row(3, 'atyab', { governorate: 'chouf' }),
  row(4, '7aki-w-rakwe', { subcategories: ['cafes'], governorate: 'beirut' }),
  row(5, '2a3det-el-al3a', { governorate: 'south-lebanon' }),
  row(6, 'a-petit-pas', { subcategories: ['pools'], governorate: 'beirut' }),
  row(7, 'ward-hotel', { category: 'hospitality', subcategories: ['hotels'] }),
  row(8, 'ward-hotel-2', {
    category: 'hospitality',
    subcategories: ['hotels'],
    governorate: 'north-lebanon',
  }),
  row(9, 'nafas-2', { governorate: 'matn' }),
  row(10, 'matn-nafas', {
    governorate: 'matn',
    category: 'tourism',
    subcategories: ['activities'],
  }),
]
describe.each(['ar', 'en'])('directory search in %s', (locale) => {
  const docs = rows.map((r) => prepareListing(r, locale))
  function ids(q: string) {
    return listingScores(docs, q)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.doc.id)
  }
  it('matches names across scripts with vowels, numerals and alternative spellings', () => {
    for (const q of ['أَتْيَاب', 'اتـياب', 'أطيب', 'Atyab', 'Atyab الشوف'])
      expect(ids(q)).toEqual([3])
    for (const q of ['7aki w rakwe', 'Haki w Rakwe', '٧aki w rakwe', 'حكي وركوة'])
      expect(ids(q)).toEqual([4])
    for (const q of ['2a3det el 2al3a', 'قعدة القلعة']) expect(ids(q)).toEqual([5])
  })
  it('recognises locations without expanding to all businesses in the region', () => {
    for (const q of ['Jbeil', 'Byblos', 'جبيل', 'byblso']) expect(ids(q)).toEqual([1, 2])
    for (const q of ['Sidon', 'Sayda', 'صيدا']) expect(ids(q)).toEqual([5])
  })
  it('matches category and area together in either order', () => {
    for (const q of [
      'مطاعم بجبيل',
      'المطاعم في جبيل',
      'restaurants in Byblos',
      'Byblos restaurants',
      'مطاعم Jbeil',
      'mata3em jbeil',
    ])
      expect(ids(q)).toEqual([1])
    expect(ids('مقاهي جبيل')).toEqual([2])
    expect(ids('gyms Beirut')).toEqual([6])
    expect(ids('مسابح بيروت')).toEqual([])
  })
  it('ranks a full brand first and separates shared names by locality', () => {
    expect(ids('Matn Nafas')[0]).toBe(10)
    expect(ids('Ward Hotel')).toEqual([7, 8])
    expect(ids('فندق ورد جونية')).toEqual([7])
    expect(ids('Ward Hotel Ehden')).toEqual([8])
  })
  it('only searches the published card text in both languages', () => {
    expect(ids('فتوش')).toContain(3)
    expect(ids('Sea Castle')).toContain(5)
    expect(ids('Private notes')).toEqual([])
    expect(ids('unpublished spelling')).toEqual([])
    expect(ids('!?')).toEqual([])
    expect(ids('zxvvqwwzx')).toEqual([])
  })
  it('does not restore an unverified category or location on a held entry', () => {
    const held = prepareListing(row(11, '3al-3atabe', { city: 'jbeil' }), locale)
    expect(held.areas).toEqual([])
    expect(held.categories).toEqual([])
    expect(held.phonetic).toEqual([])
  })
})
it('pairs the Arabic spellings and public areas with the right listing', () => {
  for (const slug of Object.keys(content)) {
    const entry = directoryCopy(slug)!
    if (entry.held) {
      expect(entry.search).toBeUndefined()
      continue
    }
    expect(entry.search?.names[0]).toMatch(/[ء-ي]/u)
    if (entry.search?.area) {
      expect(entry.en.title.endsWith(entry.search.area[0])).toBe(true)
      expect(entry.ar.title.endsWith(entry.search.area[1])).toBe(true)
    }
    expect(entry.ar.tagline).toMatch(/[ء-ي]/u)
  }
})

it('keeps ambiguous addresses out of locality matches without hiding the business', () => {
  const pool = prepareListing(
    row(12, 'hamra-pool', { city: 'zgharta', governorate: 'north-lebanon' }),
    'ar',
  )
  expect(pool.areas).toEqual([])
  expect(listingScores([pool], 'Hamra Pool')).toHaveLength(1)
  expect(listingScores([pool], 'مسابح زغرتا')).toHaveLength(0)
})
