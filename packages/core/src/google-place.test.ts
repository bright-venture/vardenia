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
})
