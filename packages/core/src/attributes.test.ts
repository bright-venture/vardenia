import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_GROUPS,
  ACTIVITY_LEVEL_SLUGS,
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_SLUGS,
  AMENITY_SLUGS,
  BASE_AMENITY_SLUGS,
  HOTEL_FACILITY_AMENITIES,
  GUEST_PRICE_SLUGS,
  RETIRED_AMENITY_SLUGS,
  amenitiesFor,
  filterAmenitiesFor,
  canBeFreeEntry,
  guestPricesFor,
  visitFieldsFor,
} from './attributes'

// Amenities per kind of place, for the partner form (15 December 2026).
describe('amenitiesFor', () => {
  it('leaves out what does not fit the kind', () => {
    expect(amenitiesFor(['cafes'])).not.toContain('spa')
    expect(amenitiesFor(['pools'])).not.toContain('pool')
    expect(amenitiesFor(['gyms'])).not.toContain('halal')
    expect(amenitiesFor(['historic-sites'])).not.toContain('alcohol')
    // Food options only where food is the main offer (15 December 2026).
    for (const kind of ['pools', 'festivals', 'gyms', 'malls', 'nightlife']) {
      expect(amenitiesFor([kind])).not.toContain('halal')
      expect(amenitiesFor([kind])).not.toContain('vegetarian')
    }
    expect(amenitiesFor(['pools'])).not.toContain('outdoor-seating')
    // Nothing related to religion (15 December 2026).
    for (const kind of ['historic-sites', 'malls', 'gyms', 'restaurants', 'other']) {
      expect(amenitiesFor([kind])).not.toContain('prayer-room')
    }
    expect(RETIRED_AMENITY_SLUGS).toContain('prayer-room')
    expect(amenitiesFor(['cafes'])).toEqual(expect.arrayContaining(['halal', 'vegetarian']))
  })
  it('offers the kind-specific amenities where they fit', () => {
    expect(amenitiesFor(['gyms'])).toEqual(
      expect.arrayContaining(['showers', 'lockers', 'women-only-hours', 'group-classes']),
    )
    expect(amenitiesFor(['pools'])).toEqual(expect.arrayContaining(['lifeguard', 'sunbeds']))
    expect(amenitiesFor(['car-rental'])).toContain('comes-to-you')
    // Services are counters (Whish, OMT): nothing about coming to you.
    expect(amenitiesFor(['services'])).not.toContain('comes-to-you')
    expect(amenitiesFor(['cafes'])).not.toContain('lockers')
  })
  it('joins the lists of a listing filed under several kinds', () => {
    expect(amenitiesFor(['malls', 'gyms'])).toEqual(
      expect.arrayContaining(['pool', 'spa', 'family-friendly', 'cinema', 'lockers']),
    )
  })
  it('gives the first sixteen to restaurants, unknown kinds and no kind', () => {
    for (const kinds of [['restaurants'], ['other'], []]) {
      expect(amenitiesFor(kinds)).toEqual([...BASE_AMENITY_SLUGS])
    }
    expect(amenitiesFor(['cafes', 'restaurants'])).toEqual(
      expect.arrayContaining([...BASE_AMENITY_SLUGS, 'kids-play-area']),
    )
  })
  it('gives a hotel only what its facilities do not already ask', () => {
    expect(amenitiesFor(['hotels'])).toEqual([
      'sea-view',
      'mountain-view',
      'valet-parking',
      'family-friendly',
    ])
  })
  it('keeps the other kinds untouched: a hotel and a restaurant together get both lists', () => {
    expect(amenitiesFor(['hotels', 'restaurants'])).toEqual([...BASE_AMENITY_SLUGS])
  })
  it('offers a hotel in the public filter the amenities its facilities answer too', () => {
    const offered = filterAmenitiesFor(['hotels'])
    for (const slug of Object.keys(HOTEL_FACILITY_AMENITIES)) expect(offered).toContain(slug)
    for (const slug of amenitiesFor(['hotels'])) expect(offered).toContain(slug)
    // Nothing a hotel cannot be asked or answer: no restaurant items.
    for (const slug of ['outdoor-seating', 'live-music', 'alcohol', 'halal', 'vegetarian']) {
      expect(offered).not.toContain(slug)
    }
  })
  it("leaves every other kind's filter exactly as the form offers it", () => {
    for (const kinds of [['restaurants'], ['getaways'], ['cafes'], ['pools'], []]) {
      expect(filterAmenitiesFor(kinds)).toEqual(amenitiesFor(kinds))
    }
  })
  it('maps each facility to an amenity and a hotel facility that exists', async () => {
    const { HOTEL_FACILITIES } = await import('./hotel-options')
    const facilities = HOTEL_FACILITIES.map((f) => f.slug)
    for (const [amenity, list] of Object.entries(HOTEL_FACILITY_AMENITIES)) {
      expect(AMENITY_SLUGS).toContain(amenity)
      for (const facility of list) expect(facilities).toContain(facility)
    }
  })
  it('keeps the AMENITIES order and only known slugs', () => {
    const list = amenitiesFor(['festivals'])
    expect(list).toEqual(AMENITY_SLUGS.filter((slug) => list.includes(slug)))
  })
  it('keeps the first sixteen in the enum order they always had', () => {
    expect(AMENITY_SLUGS.slice(0, 16)).toEqual(BASE_AMENITY_SLUGS)
    expect(BASE_AMENITY_SLUGS[0]).toBe('sea-view')
    expect(BASE_AMENITY_SLUGS[15]).toBe('air-conditioning')
  })
})

// What a visitor pays (15 December 2026).
describe('guestPricesFor', () => {
  it('names the prices each kind can state', () => {
    expect(guestPricesFor(['pools'])).toEqual(['entry', 'child'])
    expect(guestPricesFor(['gyms'])).toEqual(['day-pass', 'week-pass', 'month-pass'])
    expect(guestPricesFor(['guided-tours'])).toEqual(['per-person', 'child'])
    expect(guestPricesFor(['festivals'])).toEqual(['ticket'])
    expect(guestPricesFor(['nightlife'])).toEqual(['entry', 'minimum-charge'])
  })
  it('gives none to cafes, malls, services, restaurants and stays', () => {
    for (const kind of ['cafes', 'malls', 'services', 'restaurants', 'hotels', 'getaways']) {
      expect(guestPricesFor([kind])).toEqual([])
    }
  })
  it('keeps the GUEST_PRICE_KINDS order for several kinds', () => {
    const list = guestPricesFor(['gyms', 'pools'])
    expect(list).toEqual(GUEST_PRICE_SLUGS.filter((slug) => list.includes(slug)))
  })
  it('allows free entry for historic sites and festivals only', () => {
    expect(canBeFreeEntry(['historic-sites'])).toBe(true)
    expect(canBeFreeEntry(['festivals'])).toBe(true)
    expect(canBeFreeEntry(['pools'])).toBe(false)
  })
})

describe('activities (16 December 2026)', () => {
  it('state their kinds of activity, a price list and the season, nothing else', () => {
    expect(visitFieldsFor(['activities'])).toEqual(['activityTypes', 'activityOffers', 'season'])
    expect(guestPricesFor(['activities'])).toEqual([])
  })

  it('offer no pool and no pets', () => {
    expect(amenitiesFor(['activities'])).not.toContain('pool')
    expect(amenitiesFor(['activities'])).not.toContain('pet-friendly')
    expect(amenitiesFor(['activities'])).toContain('equipment-provided')
  })

  it('have unique kinds, each in a known group, with an Arabic name', () => {
    expect(new Set(ACTIVITY_TYPE_SLUGS).size).toBe(ACTIVITY_TYPES.length)
    const groups = ACTIVITY_GROUPS.map((g) => g.slug)
    for (const kind of ACTIVITY_TYPES) {
      expect(groups).toContain(kind.group)
      expect(kind.ar.trim()).not.toBe('')
    }
    expect(ACTIVITY_TYPE_SLUGS).toEqual(
      expect.arrayContaining(['skydiving', 'scuba-diving', 'horse-riding', 'skiing']),
    )
    expect(ACTIVITY_LEVEL_SLUGS).toEqual(['beginners', 'experienced'])
  })
})
