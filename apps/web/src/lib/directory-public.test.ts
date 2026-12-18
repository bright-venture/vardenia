import { describe, it, expect } from 'vitest'
import { publicFields, directoryCopy, directoryWhere } from './directory-public'
import { directoryDemos, isPreviewBusiness } from './review-listing'
import { listingSchema } from './structured-data'
import content from './directory-copy.json'
import { richTextToPlain } from './plain-text'

describe('Public directory verification', () => {
  it('preserves identity, photos, localized copy and visibility on every reviewed listing', () => {
    const slugs = Object.keys(content)
    expect(slugs).toHaveLength(1320)
    for (const slug of slugs) {
      expect(directoryDemos).not.toContain(slug)
      for (const locale of ['en', 'ar']) {
        const input = {
          id: 77,
          slug,
          qrCode: 14,
          heroImage: { id: 321 },
          gallery: [{ id: 43 }],
          description: null,
          seo: { noIndex: false },
          address: 'hidden',
          contact: { phone: 'hidden' },
          openingHours: ['hidden'],
          amenities: ['hidden'],
          location: [35, 33],
          priceRange: 'hidden',
          menu: 45,
          booking: { enabled: true },
        }
        const doc = publicFields(input, locale)
        const copy = directoryCopy(slug, locale)!
        expect([doc.id, doc.slug, doc.qrCode, doc.heroImage, doc.gallery]).toEqual([
          77,
          slug,
          14,
          input.heroImage,
          input.gallery,
        ])
        expect(richTextToPlain(doc.description)).toContain(
          copy.text.description.replace(/\s+/g, ' ').trim(),
        )
        expect(doc.seo.noIndex).toBe(isPreviewBusiness(doc))
        expect(doc.booking.enabled).toBe(false)
        expect(doc.contact?.phone || '').toBe(copy.phone)
        expect(doc.openingHours).toHaveLength(slug === 'teleferique' ? 7 : 0)
        expect([doc.address, doc.priceRange, doc.location, doc.menu, doc.amenities]).toEqual([
          null,
          null,
          null,
          null,
          [],
        ])
        expect(input.address).toBe('hidden')
      }
    }
  })
  it('keeps new records independent and does not republish noindex records', () => {
    const other = { slug: 'another-place', contact: { phone: 'available' } }
    expect(publicFields(other, 'en')).toBe(other)
    const doc = publicFields(
      { slug: 'teleferique', seo: { noIndex: true, title: 'Teleferique' }, name: 'Teleferique' },
      'en',
    )
    expect(doc.seo.noIndex).toBe(true)
    const schema = listingSchema({ ...doc, directoryAreaOnly: true, town: 'Saida' }, 'en')
    expect(schema['@type']).toBe('WebPage')
    expect(schema).not.toHaveProperty('address')
  })
  it('corrects categories before pagination and excludes unconfirmed facts from filters', () => {
    const doc = publicFields(
      { slug: 'seaways', category: 'hospitality', subcategories: ['hotels'] },
      'en',
    )
    expect(doc.category).toBe('food-and-beverage')
    expect(doc.subcategories).toEqual(['pools'])
    expect(directoryWhere({}, doc.category, 'pools').or).toContainEqual({
      slug: { in: expect.arrayContaining(['seaways']) },
    })
    expect(directoryWhere({}, undefined, undefined, true).slug).toEqual({
      not_in: expect.arrayContaining(['seaways']),
    })
  })
})
