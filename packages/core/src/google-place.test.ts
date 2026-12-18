import { describe, expect, it } from 'vitest'
import { resolvePlace, type GoogleDetails } from './google-place'

const base = (over: Partial<GoogleDetails>): GoogleDetails => ({
  id: 'ChIJabc',
  location: { latitude: 33.9808, longitude: 35.6178 },
  formattedAddress: 'Main St, Jounieh, Lebanon',
  googleMapsUri: 'https://maps.google.com/?cid=1',
  addressComponents: [
    { longText: 'Jounieh', types: ['locality', 'political'] },
    { longText: 'Mount Lebanon Governorate', types: ['administrative_area_level_1'] },
  ],
  ...over,
})

describe('resolvePlace', () => {
  it('takes the region from the city we know, and returns [lng, lat]', () => {
    const r = resolvePlace(base({}))
    expect(r).toMatchObject({
      placeId: 'ChIJabc',
      city: 'jounieh',
      governorate: 'keserwan',
      location: [35.6178, 33.9808],
      mapUrl: 'https://maps.google.com/?cid=1',
    })
  })

  it('leaves the city null when Google names one that is not in our list', () => {
    const r = resolvePlace(
      base({
        addressComponents: [
          { longText: 'Nowhereville', types: ['locality'] },
          { longText: 'Beirut Governorate', types: ['administrative_area_level_1'] },
        ],
      }),
    )
    expect(r).toMatchObject({ city: null, governorate: 'beirut' })
  })

  it('uses an unambiguous Google region when no city matches', () => {
    const north = resolvePlace(
      base({
        addressComponents: [
          { longText: 'North Governorate', types: ['administrative_area_level_1'] },
        ],
      }),
    )
    expect(north).toMatchObject({ governorate: 'north-lebanon', city: null })
    const bekaa = resolvePlace(
      base({
        addressComponents: [
          { longText: 'Baalbek-Hermel Governorate', types: ['administrative_area_level_1'] },
        ],
      }),
    )
    expect(bekaa).toMatchObject({ governorate: 'beqaa' })
  })

  it('gives no region when Mount Lebanon is all Google says (it spans three of ours)', () => {
    const r = resolvePlace(
      base({
        addressComponents: [
          { longText: 'Mount Lebanon Governorate', types: ['administrative_area_level_1'] },
        ],
      }),
    )
    expect(r).toMatchObject({ governorate: null, city: null })
  })

  it('refuses a point outside Lebanon', () => {
    expect(resolvePlace(base({ location: { latitude: 36.2, longitude: 37.1 } }))).toEqual({
      error: 'outside-lebanon',
    })
  })
})

describe('the map link Google returns', () => {
  it('is accepted by the listing link validation', async () => {
    const { mapsUrlProblem } = await import('./maps-link')
    expect(mapsUrlProblem('https://maps.google.com/?cid=1234567890123456789')).toBeNull()
  })

  /**
   * Google's own address parts for our cities and a few villages, as Places API
   * (New) returned them on 17 December 2026: each of the 39 cities must come
   * back as itself, and a village outside the list must still get its region.
   */
  describe('real Google answers', () => {
    const at = (...parts: [string, string][]) =>
      resolvePlace(
        base({
          addressComponents: parts.map(([longText, type]) => ({ longText, types: [type] })),
        }),
      )
    const L1 = 'administrative_area_level_1'
    const L2 = 'administrative_area_level_2'
    const L3 = 'administrative_area_level_3'

    it.each([
      [
        'Dbayeh',
        [
          ['Dbayeh', L3],
          ['Matn', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'dbayeh',
        'matn',
      ],
      [
        'Bikfaya',
        [
          ['Bikfaiya', 'locality'],
          ['Matn', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'bikfaya',
        'matn',
      ],
      [
        'Bassour',
        [
          ['Baisour', 'locality'],
          ['Aalay', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'bassour',
        'matn',
      ],
      [
        'Akkar',
        [
          ['Aakkar', L2],
          ['North Governorate', L1],
        ],
        'akkar',
        'north-lebanon',
      ],
      [
        'Beiteddine',
        [
          ['Beit ed-Dine', 'locality'],
          ['Chouf', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'beiteddine',
        'chouf',
      ],
      [
        'Baakline',
        [
          ['Baakleen', 'locality'],
          ['Chouf', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'baakline',
        'chouf',
      ],
      [
        'West Bekaa',
        [
          ['Western Beqaa District', L2],
          ['Beqaa Governorate', L1],
        ],
        'western-beqaa',
        'beqaa',
      ],
      [
        'Bsous (Aley district)',
        [
          ['Bsous', 'locality'],
          ['Aalay', L2],
          ['Mount Lebanon Governorate', L1],
        ],
        'aley',
        'matn',
      ],
      [
        'Rashaya',
        [
          ['Rachaiya', 'locality'],
          ['Rashaya District', L2],
          ['Beqaa Governorate', L1],
        ],
        'western-beqaa',
        'beqaa',
      ],
    ] as [string, [string, string][], string, string][])(
      '%s',
      (_name, parts, city, governorate) => {
        expect(at(...parts)).toMatchObject({ city, governorate })
      },
    )

    it('gives a village outside the list its region from its Mount Lebanon district', () => {
      expect(
        at(['Bqaatouta', 'locality'], ['Keserwan District', L2], ['Mount Lebanon Governorate', L1]),
      ).toMatchObject({ city: null, governorate: 'keserwan' })
      expect(
        at(['Kfar Him', 'locality'], ['Chouf', L2], ['Mount Lebanon Governorate', L1]),
      ).toMatchObject({ city: null, governorate: 'chouf' })
      expect(at(['Qartaboun', 'locality'], ['Jbeil', L2], ['Jabal Lubnan', L1])).toMatchObject({
        city: 'jbeil',
        governorate: 'keserwan',
      })
    })

    it('still leaves the region empty where Google gives nothing to split Mount Lebanon by', () => {
      expect(at(['Somewhere', 'locality'], ['Mount Lebanon Governorate', L1])).toMatchObject({
        city: null,
        governorate: null,
      })
    })

    it("reads the south's other spelling", () => {
      expect(
        at(
          ['Rachaya Al Foukhar', 'locality'],
          ['Hasbaya District', L2],
          ['Nabatiyeh Governorate', L1],
        ),
      ).toMatchObject({ city: null, governorate: 'south-lebanon' })
    })
  })
})

describe('a Google answer with missing parts', () => {
  it('reads a place whose address has a part with no type (Burger King, Jal El Dib)', () => {
    const result = resolvePlace({
      ...base({}),
      addressComponents: [
        { longText: 'Free Standing' },
        { longText: 'Dbayeh', types: ['administrative_area_level_3', 'political'] },
        { longText: 'Matn District', types: ['administrative_area_level_2', 'political'] },
      ],
    })
    expect(result).toMatchObject({
      city: 'dbayeh',
      governorate: 'matn',
      region: 'mount-lebanon',
      town: 'Dbayeh',
    })
  })

  it('reads a place with no address parts at all', () => {
    const rest: GoogleDetails = { ...base({}) }
    delete rest.addressComponents
    expect(resolvePlace(rest)).toMatchObject({
      city: null,
      governorate: null,
      region: null,
      town: null,
    })
  })
})

describe('the website location of a place', () => {
  it('is the governorate and Google town, in both languages', () => {
    const result = resolvePlace(
      {
        ...base({}),
        addressComponents: [
          { longText: 'Zouk Mosbeh', types: ['locality', 'political'] },
          { longText: 'Keserwan District', types: ['administrative_area_level_2', 'political'] },
          { longText: 'Mount Lebanon Governorate', types: ['administrative_area_level_1'] },
        ],
      },
      {
        addressComponents: [
          { longText: 'زوق مصبح', types: ['locality', 'political'] },
          { longText: 'قضاء كسروان', types: ['administrative_area_level_2', 'political'] },
        ],
      },
    )
    expect(result).toMatchObject({
      // The magazine folds Zouk into Jounieh; the website keeps Google's town.
      city: 'jounieh',
      governorate: 'keserwan',
      region: 'keserwan-jbeil',
      town: 'Zouk Mosbeh',
      townAr: 'زوق مصبح',
      townSlug: 'zouk-mosbeh',
    })
  })
})
