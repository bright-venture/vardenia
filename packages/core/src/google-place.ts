/**
 * A Google place, turned into what a listing stores.
 *
 * Pure: the server fetches the place (apps/web lib/google-places) and hands it
 * here, so the rules below are tested without the network and the browser can
 * never choose them.
 *
 * # Region and city
 *
 * Our "governorate" values are the seven regions of ./regions, not Google's
 * official governorates ("Mount Lebanon" alone covers three of ours), so the
 * region comes from the city when Google's locality, sub-locality or district
 * names one of ours (cityForPlace). Only when no city matches does Google's own
 * region decide, and only where it is unambiguous. Otherwise the governorate is
 * null and the form asks for it. The city is never invented: it is null when
 * Google's is not in our list.
 */

import {
  GOVERNORATES,
  cityForPlace,
  isWithinLebanon,
  placeKey,
  type GovernorateSlug,
} from './regions'

export interface GoogleDetails {
  id: string
  location: { latitude: number; longitude: number }
  formattedAddress: string
  googleMapsUri: string
  addressComponents: { longText: string; types: string[] }[]
}

export interface PlaceResult {
  placeId: string
  mapUrl: string
  /** Payload's order: [longitude, latitude]. */
  location: [number, number]
  address: string
  governorate: GovernorateSlug | null
  city: string | null
}

/** Google's region names that point at exactly one of our regions. */
const REGION_BY_GOOGLE: Readonly<Record<string, GovernorateSlug>> = {
  beirut: 'beirut',
  north: 'north-lebanon',
  akkar: 'north-lebanon',
  bekaa: 'beqaa',
  beqaa: 'beqaa',
  'baalbek hermel': 'beqaa',
  south: 'south-lebanon',
  nabatieh: 'south-lebanon',
}

const CITY_TYPES = [
  'locality',
  'sublocality',
  'sublocality_level_1',
  'administrative_area_level_2',
  'neighborhood',
]

export function resolvePlace(details: GoogleDetails): PlaceResult | { error: 'outside-lebanon' } {
  const { latitude, longitude } = details.location
  if (!isWithinLebanon(latitude, longitude)) return { error: 'outside-lebanon' }

  let city: string | null = null
  for (const type of CITY_TYPES) {
    for (const part of details.addressComponents.filter((c) => c.types.includes(type))) {
      city = cityForPlace(part.longText)
      if (city) break
    }
    if (city) break
  }

  let governorate: GovernorateSlug | null = null
  if (city) {
    governorate = GOVERNORATES.find((g) => g.cities.some((c) => c.slug === city))?.slug ?? null
  } else {
    const region = details.addressComponents.find((c) =>
      c.types.includes('administrative_area_level_1'),
    )
    const key = region ? placeKey(region.longText).replace(/ governorate$/, '') : ''
    governorate = REGION_BY_GOOGLE[key] ?? null
  }

  return {
    placeId: details.id,
    mapUrl: details.googleMapsUri,
    location: [longitude, latitude],
    address: details.formattedAddress,
    governorate,
    city,
  }
}
