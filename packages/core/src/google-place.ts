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
 * names one of ours (cityForPlace). Only when no city matches does Google's
 * district decide (Mount Lebanon's, see REGION_BY_DISTRICT), then Google's own
 * region, and only where it is unambiguous. Otherwise the governorate is
 * null and the form asks for it. The city is never invented: it is null when
 * Google's is not in our list.
 */

import { websiteFromGoogle, type WebsiteLocation } from './website-location'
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
  /** Google leaves out a part's types (or the whole list) now and then. */
  addressComponents?: { longText?: string; types?: string[] }[]
}

export interface PlaceResult {
  placeId: string
  mapUrl: string
  /** Payload's order: [longitude, latitude]. */
  location: [number, number]
  address: string
  /** The magazine's region and city (./regions): only compared, never written to a listing. */
  governorate: GovernorateSlug | null
  city: string | null
  /** The website's location: one of the nine governorates and Google's town. */
  region: WebsiteLocation['region']
  town: string | null
  townAr: string | null
  townSlug: string | null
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
  nabatiyeh: 'south-lebanon',
  // The official name since 2017; our Keserwan region carries Jbeil too.
  'keserwan jbeil': 'keserwan',
}

/**
 * Google's districts (administrative_area_level_2) in Mount Lebanon, which
 * Google's region ("Mount Lebanon Governorate") cannot split into ours. Used only
 * when no city matched, so a village such as Bqaatouta (Keserwan District) or
 * Kfar Him (Chouf) still gets its region (17 December 2026).
 */
const REGION_BY_DISTRICT: Readonly<Record<string, GovernorateSlug>> = {
  matn: 'matn',
  metn: 'matn',
  baabda: 'matn',
  aley: 'matn',
  aalay: 'matn',
  keserwan: 'keserwan',
  kesrouan: 'keserwan',
  kesrwan: 'keserwan',
  jbeil: 'keserwan',
  byblos: 'keserwan',
  chouf: 'chouf',
  shouf: 'chouf',
}

/** "Keserwan District", "Rashaya District", "Bsous Municipality": the plain name. */
const plainName = (name: string) =>
  placeKey(name).replace(/ (district|municipality|governorate|caza|qada)$/, '')

const CITY_TYPES = [
  'locality',
  'sublocality',
  'sublocality_level_1',
  // Where Google puts some towns, Dbayeh among them.
  'administrative_area_level_3',
  'administrative_area_level_2',
  'neighborhood',
]

const partsOf = (details: Pick<GoogleDetails, 'addressComponents'> | null | undefined) =>
  (details?.addressComponents ?? []).map((c) => ({
    longText: c.longText ?? '',
    types: c.types ?? [],
  }))

/**
 * `arabic` is the same place read with languageCode=ar, for the town's Arabic
 * name; without it the town has no Arabic unless it is one of our cities.
 */
export function resolvePlace(
  details: GoogleDetails,
  arabic?: Pick<GoogleDetails, 'addressComponents'> | null,
): PlaceResult | { error: 'outside-lebanon' } {
  const { latitude, longitude } = details.location
  if (!isWithinLebanon(latitude, longitude)) return { error: 'outside-lebanon' }
  const parts = partsOf(details)

  let city: string | null = null
  for (const type of CITY_TYPES) {
    for (const part of parts.filter((c) => c.types.includes(type))) {
      city = cityForPlace(part.longText) ?? cityForPlace(plainName(part.longText))
      if (city) break
    }
    if (city) break
  }

  let governorate: GovernorateSlug | null = null
  if (city) {
    governorate = GOVERNORATES.find((g) => g.cities.some((c) => c.slug === city))?.slug ?? null
  } else {
    const district = parts.find((c) => c.types.includes('administrative_area_level_2'))
    const region = parts.find((c) => c.types.includes('administrative_area_level_1'))
    governorate =
      (district ? REGION_BY_DISTRICT[plainName(district.longText)] : undefined) ??
      (region ? REGION_BY_GOOGLE[plainName(region.longText)] : undefined) ??
      null
  }

  return {
    placeId: details.id,
    mapUrl: details.googleMapsUri,
    location: [longitude, latitude],
    address: details.formattedAddress,
    governorate,
    city,
    ...websiteFromGoogle(parts, partsOf(arabic)),
  }
}
