import { describe, expect, it } from 'vitest'
import {
  MAX_BRANCHES_PER_BRAND,
  MAX_NEW_BRANCHES_PER_DAY,
  branchRequestSchema,
  brandKindOf,
  canHaveBrand,
} from './brand'
import { PARTNER_EDITABLE_FIELDS, STAFF_ONLY_LISTING_FIELDS } from './partner-fields'

const valid = {
  sourceListingId: 12,
  name: 'Cafe Nour Jounieh',
  region: 'keserwan-jbeil',
  town: 'Jounieh',
  address: 'Main road, Jounieh',
  mapUrl: 'https://www.google.com/maps/@33.98,35.61,17z',
}

const parse = (over: Record<string, unknown> = {}) =>
  branchRequestSchema.safeParse({ ...valid, ...over })

describe('canHaveBrand', () => {
  it('is true for any listing with a kind', () => {
    expect(canHaveBrand(['restaurants'])).toBe(true)
    expect(canHaveBrand(['restaurants', 'bars'])).toBe(true)
    // Every service since 11 December 2026.
    expect(canHaveBrand(['hotels'])).toBe(true)
    expect(canHaveBrand(['cafes'])).toBe(true)
    expect(canHaveBrand(['getaways'])).toBe(true)
    expect(canHaveBrand([])).toBe(false)
    expect(canHaveBrand(null)).toBe(false)
  })
  it('is false for a listing that is only a historic site (15 December 2026)', () => {
    expect(canHaveBrand(['historic-sites'])).toBe(false)
    expect(canHaveBrand(['historic-sites', 'cafes'])).toBe(true)
  })
})

describe('brandKindOf', () => {
  it('is the category, or null', () => {
    expect(brandKindOf('hospitality')).toBe('hospitality')
    expect(brandKindOf('')).toBeNull()
    expect(brandKindOf(null)).toBeNull()
  })
})

describe('limits', () => {
  it('are the agreed numbers', () => {
    expect(MAX_BRANCHES_PER_BRAND).toBe(20)
    expect(MAX_NEW_BRANCHES_PER_DAY).toBe(5)
  })
})

describe('the brand stays with the team', () => {
  it('is not on the partner allow-list', () => {
    expect(PARTNER_EDITABLE_FIELDS as readonly string[]).not.toContain('brand')
    expect(STAFF_ONLY_LISTING_FIELDS as readonly string[]).toContain('brand')
  })
})

describe('branchRequestSchema', () => {
  it('parses a minimal branch with a map link', () => {
    const r = parse()
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.sourceListingId).toBe(12)
  })

  it('accepts a point instead of a link', () => {
    const r = parse({ mapUrl: undefined, location: [35.61, 33.98] })
    expect(r.success).toBe(true)
  })

  it('needs a map link or a point', () => {
    const r = parse({ mapUrl: undefined })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0]!.path).toEqual(['mapUrl'])
  })

  it('refuses a link that is not Google Maps', () => {
    expect(parse({ mapUrl: 'https://sites.google.com/maps/evil' }).success).toBe(false)
    expect(parse({ mapUrl: 'https://evil.example/maps' }).success).toBe(false)
  })

  it('refuses a point out of range', () => {
    expect(parse({ mapUrl: undefined, location: [200, 10] }).success).toBe(false)
    expect(parse({ mapUrl: undefined, location: [35] }).success).toBe(false)
  })

  it('refuses a point or a link outside Lebanon (the one rule, isWithinLebanon)', () => {
    expect(parse({ mapUrl: undefined, location: [2.35, 48.85] }).success).toBe(false)
    expect(parse({ mapUrl: undefined, location: [33.98, 35.61] }).success).toBe(false)
    expect(parse({ mapUrl: 'https://www.google.com/maps/@48.85,2.35,15z' }).success).toBe(false)
  })

  it('needs a town, any town Google or the partner names (21 December 2026)', () => {
    expect(parse({ town: 'Jal El Dib', townAr: 'جل الديب' }).success).toBe(true)
    const blank = parse({ town: '  ' })
    expect(blank.success).toBe(false)
    if (!blank.success) expect(blank.error.issues[0]!.path).toEqual(['town'])
    expect(parse({ town: 'x'.repeat(81) }).success).toBe(false)
  })

  it("refuses an unknown region, and the magazine's own regions", () => {
    expect(parse({ region: 'atlantis' }).success).toBe(false)
    expect(parse({ region: 'matn' }).success).toBe(false)
    expect(parse({ region: 'nabatieh' }).success).toBe(true)
  })

  it('no longer takes the magazine region or city', () => {
    expect(parse({ governorate: 'keserwan' }).success).toBe(false)
    expect(parse({ city: 'jounieh' }).success).toBe(false)
  })

  it('refuses unknown keys instead of stripping them', () => {
    for (const key of [
      'tier',
      'verified',
      'slug',
      '_status',
      'booking',
      'qrCode',
      'brand',
      'submission',
      'category',
    ]) {
      const r = parse({ [key]: 'x' })
      expect(r.success, key).toBe(false)
      if (!r.success) expect(r.error.issues[0]!.code, key).toBe('unrecognized_keys')
    }
  })

  it('refuses unknown keys inside contact', () => {
    expect(parse({ contact: { phone: '+961 1 234567', tier: 'gold' } }).success).toBe(false)
  })

  it('checks and normalises contact like the listing', () => {
    const r = parse({ contact: { phone: '+961 1 234567', instagram: '@cafenour', email: '' } })
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.contact?.instagram).toBe('https://instagram.com/cafenour')
      expect(r.data.contact?.email).toBeUndefined()
    }
    expect(parse({ contact: { phone: 'call me' } }).success).toBe(false)
    expect(parse({ contact: { instagram: 'https://evil.example/x' } }).success).toBe(false)
  })

  it('takes opening hours in the listing shape', () => {
    const ok = parse({
      openingHours: [{ day: 'mon', opens: '09:00', closes: '23:00', closed: false }],
    })
    expect(ok.success).toBe(true)
    expect(
      parse({ openingHours: [{ day: 'mon', opens: '9am', closes: '23:00', closed: false }] })
        .success,
    ).toBe(false)
    expect(parse({ openingHours: [{ day: 'xyz', closed: true }] }).success).toBe(false)
  })

  it('needs a name and an address', () => {
    expect(parse({ name: '  ' }).success).toBe(false)
    expect(parse({ address: '' }).success).toBe(false)
  })

  it('needs a whole positive source id', () => {
    expect(parse({ sourceListingId: 'abc' }).success).toBe(false)
    expect(parse({ sourceListingId: -1 }).success).toBe(false)
    expect(parse({ sourceListingId: 1.5 }).success).toBe(false)
    expect(parse({ sourceListingId: true }).success).toBe(false)
  })
})
