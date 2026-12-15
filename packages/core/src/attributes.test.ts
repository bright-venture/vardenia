import { describe, expect, it } from 'vitest'
import { AMENITY_SLUGS, amenitiesFor } from './attributes'

// Amenities per kind of place, for the partner form (15 December 2026).
describe('amenitiesFor', () => {
  it('leaves out what does not fit the kind', () => {
    expect(amenitiesFor(['cafes'])).not.toContain('spa')
    expect(amenitiesFor(['pools'])).not.toContain('pool')
    expect(amenitiesFor(['gyms'])).not.toContain('halal')
    expect(amenitiesFor(['historic-sites'])).toEqual([
      'sea-view',
      'mountain-view',
      'free-parking',
      'accessible',
      'family-friendly',
      'pet-friendly',
    ])
  })
  it('joins the lists of a listing filed under several kinds', () => {
    expect(amenitiesFor(['malls', 'gyms'])).toEqual(
      expect.arrayContaining(['pool', 'spa', 'family-friendly', 'wifi']),
    )
  })
  it('offers everything to restaurants, hotels, unknown kinds and no kind', () => {
    for (const kinds of [['restaurants'], ['hotels'], ['other'], [], ['cafes', 'restaurants']]) {
      expect(amenitiesFor(kinds)).toEqual([...AMENITY_SLUGS])
    }
  })
  it('keeps the AMENITIES order and only known slugs', () => {
    const list = amenitiesFor(['festivals'])
    expect(list).toEqual(AMENITY_SLUGS.filter((slug) => list.includes(slug)))
  })
})
