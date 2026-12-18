import { describe, expect, it } from 'vitest'
import {
  DUPLICATE_PLACE_MESSAGE,
  MAX_PLACES_PER_SUBMISSION,
  isWebsiteSubmission,
  placeSubmissionSchema,
  websiteSubmissionSchema,
} from './place-submission'
import { GOVERNORATES } from './regions'
import { LISTING_GOVERNORATES } from './listing-numbers'
import { SUBMITTABLE_KIND_SLUGS, categoryOfKind, submittableKindsByCategory } from './taxonomy'

const valid = {
  name: 'Cafe Example',
  kind: 'cafes',
  governorate: 'beirut',
  city: 'beirut',
  address: 'Hamra Street, Beirut',
  ownerName: 'Sami',
  ownerEmail: 'sami@example.com',
  ownerPhone: '+96170000000',
  payVardenia: 'whish',
  layout: 'full-page',
  issue: 1,
  listingNumber: 12,
  locale: 'en',
}

const parse = (over: Record<string, unknown> = {}) =>
  placeSubmissionSchema.safeParse({ ...valid, ...over })

describe('placeSubmissionSchema', () => {
  it.each([
    ['full-spread', 600],
    ['full-page', 300],
    ['half-page', 200],
    ['three-third', 120],
    ['quarter-page', 80],
  ] as const)('%s allows exactly %i characters per placement', (layout, max) => {
    const description = 'ب'.repeat(max)
    const more = { ...valid, listingNumber: 13, layout, description }
    const exact = parse({ layout, description, morePlaces: [more] })
    expect(exact.success && exact.data.description).toBe(description)
    expect(exact.success && exact.data.morePlaces[0]?.description).toBe(description)
    expect(parse({ layout, description: description + '!' }).success).toBe(false)
    expect(parse({ morePlaces: [{ ...more, description: description + '!' }] }).success).toBe(false)
  })

  it('matches the form limits for the business name and tagline and supports editorial copy', () => {
    const name = 'A'.repeat(60)
    const tagline = 'B'.repeat(90)
    expect(parse({ name, tagline, requestDescription: true }).success).toBe(true)
    expect(parse({ name: name + '!' }).success).toBe(false)
    expect(parse({ tagline: tagline + '!' }).success).toBe(false)
  })

  it('requires a known page layout', () => {
    const without = Object.fromEntries(Object.entries(valid).filter(([k]) => k !== 'layout'))
    expect(placeSubmissionSchema.safeParse(without).success).toBe(false)
    expect(parse({ layout: 'poster' }).success).toBe(false)
    expect(parse({ layout: 'quarter-page' }).success).toBe(true)
  })

  it('parses a minimal valid object', () => {
    expect(parse().success).toBe(true)
  })

  it('strips unknown keys', () => {
    const r = parse({
      tier: 'premium',
      _status: 'published',
      payments: { cash: true, card: true, whish: true, omt: true },
      contractEndsAt: '2030-01-01',
    })
    expect(r.success).toBe(true)
    if (r.success) {
      for (const key of ['tier', '_status', 'payments', 'contractEndsAt']) {
        expect(r.data).not.toHaveProperty(key)
      }
    }
  })

  describe('kind', () => {
    it.each(SUBMITTABLE_KIND_SLUGS)('accepts %s', (kind) => {
      const r = parse({ kind })
      expect(r.success && r.data.kind).toBe(kind)
    })

    it('refuses an unknown, missing, empty, list or category-slug kind', () => {
      for (const kind of ['spaceport', '', ['cafes'], 'hospitality', 42, null]) {
        expect(parse({ kind }).success).toBe(false)
      }
      const without: Record<string, unknown> = { ...valid }
      delete without.kind
      expect(placeSubmissionSchema.safeParse(without).success).toBe(false)
    })

    it('offers the fourteen magazine kinds, every one with a category', () => {
      expect(SUBMITTABLE_KIND_SLUGS).toHaveLength(14)
      for (const soon of ['guided-tours', 'activities']) {
        expect(SUBMITTABLE_KIND_SLUGS).toContain(soon)
      }
      // The kinds of the sections hidden as coming soon are not offered, and refused.
      for (const hidden of [
        'event-planners',
        'car-rental',
        'airport-transfers',
        'private-drivers',
      ]) {
        expect(SUBMITTABLE_KIND_SLUGS).not.toContain(hidden)
        expect(parse({ kind: hidden }).success).toBe(false)
      }
      for (const kind of SUBMITTABLE_KIND_SLUGS) expect(categoryOfKind(kind)).toBeDefined()
      expect(categoryOfKind('cafes')).toBe('food-and-beverage')
      expect(categoryOfKind('hotels')).toBe('hospitality')
      expect(categoryOfKind('nope')).toBeUndefined()
    })

    it('groups the submittable kinds by category, with no empty Weddings or Transportation', () => {
      const groups = submittableKindsByCategory()
      const flat = groups.flatMap((g) => g.kinds.map((k) => k.slug))
      expect([...flat].sort()).toEqual([...SUBMITTABLE_KIND_SLUGS].sort())
      expect(groups.map((g) => g.category.slug)).not.toContain('weddings')
      expect(groups.map((g) => g.category.slug)).not.toContain('transportation')
      for (const group of groups) expect(group.kinds.length).toBeGreaterThan(0)
    })

    it('no longer takes category or subcategories: the keys are stripped', () => {
      const r = parse({ category: 'hospitality', subcategories: ['hotels', 'getaways'] })
      expect(r.success).toBe(true)
      if (r.success) {
        expect(r.data).not.toHaveProperty('category')
        expect(r.data).not.toHaveProperty('subcategories')
        expect(r.data.kind).toBe('cafes')
      }
    })
  })

  describe('payVardenia (how the business pays Vardenia)', () => {
    it('takes Whish or cash', () => {
      for (const method of ['whish', 'cash']) {
        const r = parse({ payVardenia: method })
        expect(r.success && r.data.payVardenia).toBe(method)
      }
    })

    it('is required, and refuses anything else', () => {
      for (const method of [undefined, '', 'card', 'omt', true]) {
        expect(parse({ payVardenia: method }).success, String(method)).toBe(false)
      }
    })

    it('no longer takes what guests can pay with: the keys are stripped', () => {
      const r = parse({ acceptsWhish: true, acceptsCash: true })
      expect(r.success).toBe(true)
      if (r.success) {
        expect(r.data).not.toHaveProperty('acceptsWhish')
        expect(r.data).not.toHaveProperty('acceptsCash')
      }
    })
  })

  it('drops the removed inputs: hours, price range, amenities, payments, area, photos', () => {
    const r = parse({
      openingHours: [{ day: 'mon', opens: '9am', closes: '17:00', closed: false }],
      priceRange: 'nonsense',
      amenities: ['nonsense'],
      payments: { cash: true },
      area: 'x',
      hero: 'a.jpg',
      gallery: ['b.jpg'],
      logo: 'c.png',
    })
    expect(r.success).toBe(true)
    if (r.success) {
      for (const key of [
        'openingHours',
        'priceRange',
        'amenities',
        'payments',
        'area',
        'hero',
        'gallery',
        'logo',
      ]) {
        expect(r.data).not.toHaveProperty(key)
      }
    }
  })

  it('city never changes whether the issue and listing number are valid', () => {
    // Every city of a governorate gives the same numbers.
    const keserwan = GOVERNORATES.find((g) => g.slug === 'keserwan')!
    for (const city of keserwan.cities) {
      const r = parse({ governorate: 'keserwan', city: city.slug })
      expect(r.success).toBe(true)
      if (r.success) {
        expect(r.data.issue).toBe(valid.issue)
        expect(r.data.listingNumber).toBe(valid.listingNumber)
      }
    }
    // A bad city fails on city alone, never on the numbers.
    const bad = parse({ city: 'tyre' })
    expect(bad.success).toBe(false)
    if (!bad.success) expect(bad.error.issues.every((i) => i.path[0] === 'city')).toBe(true)
  })

  it('rejects a city outside the governorate', () => {
    const r = parse({ city: 'tyre' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues.some((i) => i.path[0] === 'city')).toBe(true)
  })

  it('accepts a city inside the governorate', () => {
    expect(parse({ city: 'beirut' }).success).toBe(true)
  })

  it('lowercases the owner email', () => {
    const r = parse({ ownerEmail: 'A@B.com' })
    expect(r.success && r.data.ownerEmail).toBe('a@b.com')
  })

  it('no longer takes a page design: the key is stripped', () => {
    const r = parse({ pageTemplate: 'a' })
    expect(r.success && 'pageTemplate' in r.data).toBe(false)
  })

  it('no longer accepts a website: the key is stripped', () => {
    const r = parse({ website: 'https://example.com' })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).not.toHaveProperty('website')
  })

  describe('public contact', () => {
    it('accepts a phone, and refuses junk', () => {
      expect(parse({ publicPhone: '+961 1 234 567' }).success).toBe(true)
      expect(parse({ publicPhone: 'call me maybe' }).success).toBe(false)
      expect(parse({ publicPhone: '123' }).success).toBe(false)
    })

    it('turns an Instagram handle into a URL and keeps a good Facebook link', () => {
      const r = parse({ instagram: '@cafe.nour', facebook: 'https://facebook.com/cafe' })
      expect(r.success).toBe(true)
      if (r.success) {
        expect(r.data.instagram).toBe('https://instagram.com/cafe.nour')
        expect(r.data.facebook).toBe('https://facebook.com/cafe')
      }
    })

    it('refuses hostile and off-network links', () => {
      for (const instagram of [
        'javascript:alert(1)',
        'data:text/html,x',
        'http://instagram.com/a',
        'https://evil.com/a',
      ]) {
        expect(parse({ instagram }).success).toBe(false)
      }
      expect(parse({ facebook: 'cafe' }).success).toBe(false)
      expect(parse({ facebook: 'https://instagram.com/cafe' }).success).toBe(false)
    })

    it('treats blank phone and links as absent', () => {
      const r = parse({ publicPhone: ' ', instagram: '', facebook: '  ' })
      expect(r.success).toBe(true)
      if (r.success) {
        expect(r.data.publicPhone).toBeUndefined()
        expect(r.data.instagram).toBeUndefined()
        expect(r.data.facebook).toBeUndefined()
      }
    })
  })

  /**
   * Issue first (27 November 2026): the city is asked only for an issue that
   * covers one governorate, which the schema cannot see; the server requires
   * it there (core placeInIssue). An All Lebanon listing has none.
   */
  describe('city is optional', () => {
    it('every governorate a place can be in has at least one city', () => {
      for (const slug of LISTING_GOVERNORATES) {
        const gov = GOVERNORATES.find((g) => g.slug === slug)
        expect(gov?.cities.length, slug).toBeGreaterThan(0)
      }
    })

    it.each(['', '   ', null])('reads a blank city (%j) as no city', (city) => {
      const r = parse({ city })
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.city).toBeUndefined()
    })

    it('accepts a missing city', () => {
      const without: Record<string, unknown> = { ...valid }
      delete without.city
      const r = placeSubmissionSchema.safeParse(without)
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.city).toBeUndefined()
    })

    it('still refuses a city that is too long', () => {
      expect(parse({ city: 'x'.repeat(65) }).success).toBe(false)
    })

    it('accepts every city of every governorate, keeping the slug', () => {
      for (const gov of GOVERNORATES) {
        for (const city of gov.cities) {
          const r = parse({ governorate: gov.slug, city: city.slug })
          expect(r.success && r.data.city).toBe(city.slug)
        }
      }
    })
  })

  describe('blank optional fields', () => {
    it('still requires required fields and rejects non-blank invalid values', () => {
      expect(parse({ name: '' }).success).toBe(false)
      expect(parse({ instagram: 'ftp://x' }).success).toBe(false)
    })
  })

  describe('places as branches (11 December 2026)', () => {
    const extra = { issue: 2, governorate: 'beirut', layout: 'half-page', listingNumber: 9 }
    it('takes the address as optional', () => {
      expect(parse({ address: '  ' }).success).toBe(true)
    })
    it('lets an extra place be another branch or the same place as an earlier one', () => {
      const ok = parse({
        morePlaces: [
          { ...extra, newBranch: true, address: 'Jdeideh main road' },
          { ...extra, listingNumber: 10, samePlaceAs: 2 },
        ],
      })
      expect(ok.success).toBe(true)
    })
    it('refuses "same place as" a later place', () => {
      const out = parse({ morePlaces: [{ ...extra, samePlaceAs: 2 }] })
      expect(out.success).toBe(false)
    })
  })
})

/**
 * More than one magazine place on one form (1 December 2026): the top-level
 * fields are the first place, `morePlaces` the others.
 */
describe('placeSubmissionSchema: more places', () => {
  const extra = {
    issue: 2,
    governorate: 'south-lebanon',
    layout: 'half-page',
    listingNumber: 30,
    description: 'Our Saida branch',
  }

  it('reads a form without more places as one place', () => {
    const r = parse()
    expect(r.success && r.data.morePlaces).toEqual([])
  })

  it('keeps each extra place with its own description', () => {
    const r = parse({ morePlaces: [extra, { ...extra, listingNumber: 31, description: '' }] })
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.morePlaces).toEqual([
      { ...extra, city: undefined },
      { ...extra, listingNumber: 31, city: undefined, description: undefined },
    ])
  })

  it('refuses the same number of the same issue twice', () => {
    const r = parse({ morePlaces: [{ ...extra, issue: 1, listingNumber: 12 }] })
    expect(r.success).toBe(false)
    if (r.success) return
    expect(r.error.issues[0]).toMatchObject({
      path: ['morePlaces', 0, 'listingNumber'],
      message: DUPLICATE_PLACE_MESSAGE,
    })
    const twice = parse({ morePlaces: [extra, extra] })
    expect(twice.success).toBe(false)
  })

  it('allows the same number in two different issues', () => {
    expect(parse({ morePlaces: [{ ...extra, listingNumber: 12 }] }).success).toBe(true)
  })

  it(`caps a form at ${MAX_PLACES_PER_SUBMISSION} places`, () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...extra, listingNumber: 100 + i }))
    expect(parse({ morePlaces: many(MAX_PLACES_PER_SUBMISSION - 1) }).success).toBe(true)
    expect(parse({ morePlaces: many(MAX_PLACES_PER_SUBMISSION) }).success).toBe(false)
  })

  it('checks an extra place like the first: layout, number and city', () => {
    expect(parse({ morePlaces: [{ ...extra, layout: 'poster' }] }).success).toBe(false)
    expect(parse({ morePlaces: [{ ...extra, listingNumber: 0 }] }).success).toBe(false)
    const city = parse({ morePlaces: [{ ...extra, city: 'beirut' }] })
    expect(city.success).toBe(false)
    if (!city.success) expect(city.error.issues[0]?.path).toEqual(['morePlaces', 0, 'city'])
  })
})

describe('websiteSubmissionSchema (7 December 2026)', () => {
  const website = {
    plan: 'website',
    name: 'Cafe Example',
    kind: 'cafes',
    region: 'keserwan-jbeil',
    town: 'Jounieh',
    address: 'Main road',
    ownerName: 'Sami',
    ownerEmail: 'sami@example.com',
    ownerPhone: '+96170000000',
    payVardenia: 'cash',
    locale: 'en',
  }
  const parseWebsite = (over: Record<string, unknown> = {}) =>
    websiteSubmissionSchema.safeParse({ ...website, ...over })

  it('parses a minimal website form, with no issue, layout or number', () => {
    const parsed = parseWebsite()
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(isWebsiteSubmission(parsed.data)).toBe(true)
  })

  it('needs plan website, so a magazine form never parses as one', () => {
    expect(parseWebsite({ plan: undefined }).success).toBe(false)
    expect(parseWebsite({ plan: 'magazine' }).success).toBe(false)
  })

  it('requires a website region; the town is optional (18 December 2026)', () => {
    expect(parseWebsite({ town: '' }).success).toBe(true)
    expect(parseWebsite({ region: '' }).success).toBe(false)
    expect(parseWebsite({ region: 'keserwan' }).success).toBe(false)
    expect(parseWebsite({ region: 'nabatieh', town: 'Kfar Roummane' }).success).toBe(true)
  })

  it('takes a Google place id, and refuses one that is not', () => {
    expect(parseWebsite({ googlePlaceId: 'ChIJabcdefghij' }).success).toBe(true)
    expect(parseWebsite({ googlePlaceId: '../x' }).success).toBe(false)
  })

  it('requires how the owner pays', () => {
    expect(parseWebsite({ payVardenia: undefined }).success).toBe(false)
  })

  it('strips a smuggled tier, price, issue or number', () => {
    const parsed = parseWebsite({ tier: 'platinum', price: 1, issue: 3, listingNumber: 4 })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      for (const key of ['tier', 'price', 'issue', 'listingNumber']) {
        expect(parsed.data).not.toHaveProperty(key)
      }
    }
  })

  it('is never true for a magazine form', () => {
    const parsed = parse()
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(isWebsiteSubmission(parsed.data)).toBe(false)
  })
})
