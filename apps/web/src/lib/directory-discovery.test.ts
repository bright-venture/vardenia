import { describe, expect, it } from 'vitest'
import { listingArea, listingSearch, localizedListingSeo } from './listing-search'
import { rankNearby } from './nearby'
import { directoryListSchema, listingSchema } from './structured-data'

const place = {
  name: 'Example Kitchen',
  slug: 'example-kitchen',
  category: 'food-and-beverage',
  subcategories: ['restaurants'],
  // The website's region and town (core website-location).
  region: 'south-lebanon',
  town: 'Saida',
  townAr: 'صيدا',
  townSlug: 'sidon',
  tagline: 'Lunch by the harbour',
  seo: {
    title: 'Lunch by the harbour',
    description:
      'Visit the old harbour for a lunch of fresh fish with a view over the water and the boats. The terrace is…',
  },
}

describe('Directory discovery', () => {
  it('keeps the business name and authored search description in markup', () => {
    expect(listingSchema({ ...place, relatedSlugs: [place.slug, 'other'] }, 'en')).toMatchObject({
      '@type': 'Restaurant',
      name: place.name,
      description: place.seo.description,
      mainEntityOfPage: {
        name: place.name,
        relatedLink: [expect.stringMatching(/\/directory\/other$/)],
      },
    })
  })
  it('keeps local overrides and search visibility when Arabic fields fall back to English', () => {
    const seo = { ...place.seo, title: 'غداء على المرفأ', noIndex: true, image: 354 }
    expect(localizedListingSeo(seo, 'ar')).toEqual({ ...seo, description: undefined })
    expect(localizedListingSeo(place.seo, 'ar')?.title).toBeUndefined()
    expect(listingSearch(place, 'ar').description).toContain('صيدا')
  })
  it('omits disputed category claims until the admin changes the kind', () => {
    const entry = { ...place, slug: 'seaways', category: 'hospitality', subcategories: ['hotels'] }
    expect(listingSchema(entry, 'en')['@type']).toBe('Thing')
    expect(listingSearch(entry, 'en').title).toBe('Example Kitchen | Saida')
    expect(listingSearch(entry, 'ar').title).not.toContain('فندق')
    expect(listingSchema({ ...place, slug: entry.slug }, 'en')['@type']).toBe('Restaurant')
  })
  it('does not use a different venue’s import for search', () => {
    const entry = { ...place, slug: 'sobh-w-leil', tagline: 'Visit Sama El Deir' }
    expect(listingSearch(entry, 'en').description).not.toContain('Sama El Deir')
    expect(listingSearch({ ...entry, tagline: 'Lunch on the terrace' }, 'en').description).toBe(
      'Lunch on the terrace',
    )
  })
  it('links to valid areas only', () => {
    expect(listingArea(place, 'en')?.query.toString()).toBe('where=south-lebanon&city=sidon')
    expect(listingArea({ ...place, town: null, townSlug: null }, 'en')?.query.toString()).toBe(
      'where=south-lebanon',
    )
    expect(listingArea({ ...place, region: 'unknown' }, 'ar')).toBeUndefined()
  })
  it('skips hidden and demo pages and respects brand destinations', () => {
    const demo = { slug: 'nhar-azra2' }
    const hidden = { slug: 'hidden', seo: { noIndex: true } }
    expect(directoryListSchema([demo, hidden], '/directory', 'ar')).toBeNull()
    const schema = directoryListSchema(
      [demo, place, hidden, { slug: 'branch', brandCard: { slug: 'group', name: 'Group' } }],
      '/directory',
      'en',
    )
    expect(schema?.itemListElement).toMatchObject([
      {
        position: 1,
        name: place.name,
        url: expect.stringMatching(/\/directory\/example-kitchen$/),
      },
      { position: 2, name: 'Group', url: expect.stringMatching(/\/brands\/group$/) },
    ])
  })
  it('rotates equally relevant neighbours and avoids unrelated fillers', () => {
    const options = [1, 2, 3, 4].map((id) => ({
      ...place,
      id,
      subcategories: [id === 3 ? 'cafes' : 'restaurants'],
    }))
    expect(rankNearby({ ...place, id: 2 }, options).map((p) => p.id)).toEqual([4, 1])
  })
})
