import { describe, expect, it } from 'vitest'
import { listingSearch } from './listing-search'
import { isPreviewBusiness } from './review-listing'
import { listingSchema } from './structured-data'
import { buildMetadata } from './seo'

const place = {
  name: 'Dar Khyar',
  slug: 'dar-khyar',
  category: 'food-and-beverage',
  subcategories: ['restaurants'],
  region: 'north-lebanon',
  town: 'Batroun',
  townAr: 'البترون',
  townSlug: 'batroun',
  description: { root: { children: [{ text: 'Dar Khyar byenzad 3a wa2fet l akel.' }] } },
}

describe('Directory listing search copy', () => {
  it.each(['en', 'ar'] as const)(
    'uses the public area and business type consistently in %s',
    (locale) => {
      const copy = listingSearch(place, locale)
      expect(copy.title).toBe(
        locale === 'en' ? 'Dar Khyar | Restaurant in Batroun' : 'Dar Khyar | مطعم في البترون',
      )
      expect(copy.answer).toBe(
        locale === 'en'
          ? 'Dar Khyar is a restaurant in the Batroun area of Lebanon.'
          : 'Dar Khyar مطعم في منطقة البترون، لبنان.',
      )
      expect(copy.description).toBe(copy.answer)
      expect(listingSchema(place, locale).description).toBe(copy.answer)
      const meta = buildMetadata({ ...copy, path: '/directory/dar-khyar', locale, seo: {} })
      expect(meta.openGraph?.description).toBe(copy.answer)
      expect(meta.twitter?.description).toBe(copy.answer)
    },
  )
  it('keeps edited descriptions, dates, distances and venue names with numerals', () => {
    const tagline = 'Bayt 3al Bahr serves lunch from 2pm on the 3rd floor, 7km from town.'
    expect(listingSearch({ ...place, name: 'Bayt 3al Bahr', tagline }, 'en').description).toBe(
      tagline,
    )
    expect(listingSearch({ ...place, tagline: 'مطعم لبناني قرب السوق.' }, 'ar').description).toBe(
      'مطعم لبناني قرب السوق.',
    )
    expect(listingSearch({ ...place, tagline: 'Un café en ville' }, 'fr').description).toBe(
      'Un café en ville',
    )
  })
  it('prefers usable body copy over a mismatched tagline', () => {
    const description = { root: { children: [{ text: 'Local dishes and a shaded terrace.' }] } }
    expect(
      listingSearch({ ...place, tagline: 'President & CEO: Example', description }, 'en')
        .description,
    ).toBe('Local dishes and a shaded terrace.')
  })
  it('omits missing areas, avoids raw slugs and keeps a corrected tagline', () => {
    const copy = listingSearch(
      { ...place, town: null, townAr: null, townSlug: null, region: 'old-slug' },
      'ar',
    )
    expect(copy.answer).toBe('Dar Khyar مطعم في لبنان.')
    expect(copy.title).not.toContain('old-slug')
    expect(listingSearch({ ...place, tagline: 'A nearby restaurant.' }, 'ar').answer).toBeTruthy()
  })
  it('uses narrower types only for an unambiguous matching category', () => {
    expect(listingSchema(place, 'en')['@type']).toBe('Restaurant')
    expect(listingSchema({ ...place, subcategories: ['cafes'] }, 'ar')['@type']).toBe(
      'CafeOrCoffeeShop',
    )
    expect(listingSchema({ ...place, subcategories: ['hotels'] }, 'en')['@type']).toBe(
      'FoodEstablishment',
    )
    expect(
      listingSchema({ ...place, subcategories: ['cafes', 'restaurants'] }, 'en')['@type'],
    ).toBe('FoodEstablishment')
    expect(
      listingSchema({ ...place, category: 'hospitality', subcategories: ['hotels'] }, 'ar')[
        '@type'
      ],
    ).toBe('Hotel')
  })
  it('never assumes reservations, hours or a map pin', () => {
    const schema = listingSchema(
      {
        ...place,
        openingHours: [{ day: 'tue', opens: '25:00', closes: '15:00' }],
        location: [50, 100],
      },
      'en',
    )
    for (const key of ['acceptsReservations', 'openingHoursSpecification', 'geo', 'amenityFeature'])
      expect(schema).not.toHaveProperty(key)
    expect(
      listingSchema({ ...place, acceptsRequests: true, publicAmenities: ['Wi-Fi'] }, 'en'),
    ).toMatchObject({ acceptsReservations: true, amenityFeature: [{ name: 'Wi-Fi', value: true }] })
  })
  it('excludes only the exact magazine demo slugs across languages', () => {
    expect(isPreviewBusiness({ name: 'نسخة تجريبية', slug: 'bayn-el-ghaym' })).toBe(true)
    expect(isPreviewBusiness({ slug: 'bayn-el-ghaym-beirut' })).toBe(false)
    expect(isPreviewBusiness(place)).toBe(false)
  })
})
