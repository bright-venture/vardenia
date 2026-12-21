import { describe, expect, it } from 'vitest'
import {
  WEBSITE_REGIONS,
  magazineMismatch,
  readWebsiteRegion,
  websiteFromGoogle,
  websiteFromMagazine,
  websiteRegionName,
  websiteTown,
  websiteTownName,
} from './website-location'
import { GOVERNORATES } from './regions'

const part = (longText: string, ...types: string[]) => ({
  longText,
  types: [...types, 'political'],
})

describe('the website regions', () => {
  it('are the nine governorates, with unique slugs', () => {
    expect(WEBSITE_REGIONS).toHaveLength(9)
    expect(new Set(WEBSITE_REGIONS.map((r) => r.slug)).size).toBe(9)
  })

  it('read old magazine region links as the new regions', () => {
    expect(readWebsiteRegion('matn')).toBe('mount-lebanon')
    expect(readWebsiteRegion('chouf')).toBe('mount-lebanon')
    expect(readWebsiteRegion('keserwan')).toBe('keserwan-jbeil')
    expect(readWebsiteRegion('north-lebanon')).toBe('north-lebanon')
    expect(readWebsiteRegion('nabatieh')).toBe('nabatieh')
    expect(readWebsiteRegion('paris')).toBeUndefined()
    expect(readWebsiteRegion(undefined)).toBeUndefined()
  })

  it('names a region in English and Arabic', () => {
    expect(websiteRegionName('keserwan-jbeil', 'en')).toBe('Keserwan-Jbeil')
    expect(websiteRegionName('mount-lebanon', 'ar')).toBe('جبل لبنان')
    expect(websiteRegionName('mount-lebanon', 'fr')).toBe('Mount Lebanon')
    expect(websiteRegionName('matn', 'en')).toBe('')
  })
})

describe('websiteFromMagazine', () => {
  it('gives every one of our 39 cities a region and its own town', () => {
    for (const g of GOVERNORATES) {
      for (const c of g.cities) {
        const w = websiteFromMagazine(g.slug, c.slug)
        expect(w.region, c.slug).not.toBeNull()
        expect(w).toMatchObject({ town: c.en, townAr: c.ar, townSlug: c.slug })
      }
    }
  })

  it.each([
    ['matn', 'aley', 'mount-lebanon'],
    ['chouf', 'damour', 'mount-lebanon'],
    ['keserwan', 'jbeil', 'keserwan-jbeil'],
    ['north-lebanon', 'tripoli', 'north-lebanon'],
    ['north-lebanon', 'akkar', 'akkar'],
    ['beqaa', 'zahle', 'beqaa'],
    ['beqaa', 'baalbek', 'baalbek-hermel'],
    ['beqaa', 'hermel', 'baalbek-hermel'],
    ['south-lebanon', 'jezzine', 'south-lebanon'],
    ['beirut', 'beirut', 'beirut'],
  ])('%s / %s is in %s', (governorate, city, region) => {
    expect(websiteFromMagazine(governorate, city).region).toBe(region)
  })

  it('keeps the region when there is no city', () => {
    expect(websiteFromMagazine('keserwan', null)).toEqual({
      region: 'keserwan-jbeil',
      town: null,
      townAr: null,
      townSlug: null,
    })
  })
})

describe('websiteTown', () => {
  it('makes Google spellings of our cities our own names', () => {
    expect(websiteTown('Bikfaiya')).toEqual({
      town: 'Bikfaya',
      townAr: 'بكفيا',
      townSlug: 'bikfaya',
    })
    expect(websiteTown('Beit ed-Dine')).toMatchObject({ townSlug: 'beiteddine' })
    expect(websiteTown('Byblos')).toMatchObject({ town: 'Jbeil', townSlug: 'jbeil' })
    expect(websiteTown('Faraya')).toMatchObject({ townSlug: 'faqra-faraya' })
  })

  it('keeps an area the magazine folds into a city as its own town', () => {
    expect(websiteTown('Zouk Mosbeh', 'زوق مصبح')).toEqual({
      town: 'Zouk Mosbeh',
      townAr: 'زوق مصبح',
      townSlug: 'zouk-mosbeh',
    })
    expect(websiteTown('Antelias')).toMatchObject({ town: 'Antelias', townSlug: 'antelias' })
  })

  it('drops "Municipality" and "District" from a name, in both languages', () => {
    expect(websiteTown('Bsous Municipality', 'بلدية بسوس')).toEqual({
      town: 'Bsous',
      townAr: 'بسوس',
      townSlug: 'bsous',
    })
  })

  it('is empty for no name', () => {
    expect(websiteTown('  ')).toEqual({ town: null, townAr: null, townSlug: null })
    expect(websiteTown(null)).toEqual({ town: null, townAr: null, townSlug: null })
  })

  it('reads a town name for the locale', () => {
    const listing = { town: 'Jal El Dib', townAr: 'جل الديب' }
    expect(websiteTownName(listing, 'ar')).toBe('جل الديب')
    expect(websiteTownName(listing, 'fr')).toBe('Jal El Dib')
    expect(websiteTownName({ town: 'Bsous', townAr: null }, 'ar')).toBe('Bsous')
  })
})

describe('websiteFromGoogle', () => {
  it('files a Keserwan place Google calls Mount Lebanon under Keserwan-Jbeil', () => {
    const w = websiteFromGoogle([
      part('Bqaatouta', 'locality'),
      part('Keserwan District', 'administrative_area_level_2'),
      part('Mount Lebanon Governorate', 'administrative_area_level_1'),
      part('Lebanon', 'country'),
    ])
    expect(w).toMatchObject({ region: 'keserwan-jbeil', town: 'Bqaatouta', townSlug: 'bqaatouta' })
  })

  it('takes the Arabic town from the Arabic read of the same place', () => {
    const w = websiteFromGoogle(
      [part('Jal El Dib', 'locality'), part('Matn District', 'administrative_area_level_2')],
      [part('جل الديب', 'locality'), part('قضاء المتن', 'administrative_area_level_2')],
    )
    expect(w).toEqual({
      region: 'mount-lebanon',
      town: 'Jal El Dib',
      townAr: 'جل الديب',
      townSlug: 'jal-el-dib',
    })
  })

  it.each([
    ['Nabatieh Governorate', 'Nabatieh District', 'nabatieh'],
    ['Akkar Governorate', 'Akkar District', 'akkar'],
    ['Baalbek-Hermel Governorate', 'Baalbek District', 'baalbek-hermel'],
    ['Beqaa Governorate', 'Rashaya District', 'beqaa'],
    ['South Governorate', 'Jezzine District', 'south-lebanon'],
    ['North Governorate', 'Batroun District', 'north-lebanon'],
    ['Mount Lebanon Governorate', 'Chouf District', 'mount-lebanon'],
    ['Keserwan-Jbeil Governorate', 'Jbeil District', 'keserwan-jbeil'],
    ['Beirut Governorate', '', 'beirut'],
  ])('%s / %s is %s', (governorate, district, region) => {
    const parts = [part('Somewhere', 'locality'), part(governorate, 'administrative_area_level_1')]
    if (district) parts.push(part(district, 'administrative_area_level_2'))
    expect(websiteFromGoogle(parts).region).toBe(region)
  })

  it('uses Google region when the district is unknown', () => {
    expect(
      websiteFromGoogle([
        part('Somewhere', 'locality'),
        part('Unheard-of District', 'administrative_area_level_2'),
        part('Nabatieh Governorate', 'administrative_area_level_1'),
      ]).region,
    ).toBe('nabatieh')
  })

  /** Burger King Jal El Dib, as Google gave it on 21 December 2026. */
  it('reads a region Google writes out from the Arabic ("Jabal Lubnan")', () => {
    const english = [
      part('Free Standing', ''),
      part('Jal El Dib', 'locality'),
      part('Highway', 'administrative_area_level_2'),
      part('Jabal Lubnan', 'administrative_area_level_1'),
      part('Lebanon', 'country'),
    ]
    expect(websiteFromGoogle(english)).toMatchObject({
      region: 'mount-lebanon',
      town: 'Jal El Dib',
    })
  })

  /** Brummana High School: Google's English reading is in Arabic (21 December 2026). */
  it('never stores an Arabic town as the English one', () => {
    const parts = [
      part('برومانا', ''),
      part('رومية', 'locality'),
      part('المتن', 'administrative_area_level_2'),
      part('محافظة جبل لبنان', 'administrative_area_level_1'),
      part('Lebanon', 'country'),
    ]
    expect(websiteFromGoogle(parts, parts)).toEqual({
      region: 'mount-lebanon',
      town: null,
      townAr: 'رومية',
      townSlug: null,
    })
  })

  it('reads one of our cities from its Arabic name when Google gives only Arabic', () => {
    const parts = [part('برمانا', 'locality'), part('المتن', 'administrative_area_level_2')]
    expect(websiteFromGoogle(parts, parts)).toMatchObject({
      region: 'mount-lebanon',
      town: 'Broummana',
      townSlug: 'broummana',
    })
  })

  it('falls back to the Arabic region name when the English one is unknown', () => {
    const english = [
      part('Somewhere', 'locality'),
      part('Highway', 'administrative_area_level_2'),
      part('Unheard-of', 'administrative_area_level_1'),
    ]
    const arabic = [
      part('مكان', 'locality'),
      part('Highway', 'administrative_area_level_2'),
      part('محافظة جبل لبنان', 'administrative_area_level_1'),
    ]
    expect(websiteFromGoogle(english, arabic).region).toBe('mount-lebanon')
    arabic[2] = part('محافظة بعلبك - الهرمل', 'administrative_area_level_1')
    expect(websiteFromGoogle(english, arabic).region).toBe('baalbek-hermel')
  })

  it('uses the town level 3 when there is no locality (Dbayeh)', () => {
    expect(
      websiteFromGoogle([
        part('Dbayeh', 'administrative_area_level_3'),
        part('Matn District', 'administrative_area_level_2'),
      ]),
    ).toMatchObject({ region: 'mount-lebanon', town: 'Dbayeh', townSlug: 'dbayeh' })
  })

  it('gets the region from one of our cities when Google gives none', () => {
    expect(websiteFromGoogle([part('Jounieh', 'locality')])).toMatchObject({
      region: 'keserwan-jbeil',
      townSlug: 'jounieh',
    })
  })

  it('is empty when Google says nothing usable', () => {
    expect(websiteFromGoogle([part('Lebanon', 'country')])).toEqual({
      region: null,
      town: null,
      townAr: null,
      townSlug: null,
    })
  })
})

describe('magazineMismatch', () => {
  it('is null when the pin is in the magazine place', () => {
    expect(
      magazineMismatch(
        { governorate: 'keserwan', city: 'jounieh' },
        { governorate: 'keserwan', city: 'jounieh' },
      ),
    ).toBeNull()
  })

  it('is region when the pin is in another magazine region', () => {
    expect(
      magazineMismatch({ governorate: 'matn', city: 'dbayeh' }, { governorate: 'keserwan' }),
    ).toBe('region')
  })

  it('is city when the magazine place names a city and the pin is elsewhere', () => {
    expect(
      magazineMismatch(
        { governorate: 'keserwan', city: null },
        { governorate: 'keserwan', city: 'jounieh' },
      ),
    ).toBe('city')
  })

  it('says nothing for a listing with no magazine place', () => {
    expect(magazineMismatch({ governorate: 'matn', city: 'aley' }, {})).toBeNull()
  })
})
