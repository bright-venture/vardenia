import type { CollectionBeforeValidateHook } from 'payload'
import type { PlaceResult } from '@vardenia/core'
import { lookupPlace } from '../lib/google-places'

/**
 * Fill a listing from the Google place it was picked from.
 *
 * Runs only when the write carries a `googlePlaceId` that differs from the
 * saved one. The place is read again here, on the server (lib/google-places),
 * so a point, region or town posted by the browser is overwritten, never
 * trusted. A failed lookup, or a place outside Lebanon, leaves the write
 * exactly as it was: the editor can still fill the place by hand.
 *
 * Since 18 December 2026 a pin fills the website location only (region, town,
 * core website-location): the magazine's region and city are what the
 * magazine form sold and are never touched here, whichever listing it is. When
 * Google names no region or town, that field is left empty and the listing
 * cannot be published until someone chooses or types it.
 *
 * After fillLocationFromMapUrl, so the picked place wins over a link typed in
 * the same write.
 */
type Lookup = (id: string) => Promise<PlaceResult | { error: string }>

export const makeFillLocationFromPlace =
  (lookup: Lookup): CollectionBeforeValidateHook =>
  async ({ data, originalDoc }) => {
    if (!data || typeof data.googlePlaceId !== 'string' || data.googlePlaceId.trim() === '')
      return data
    const id = data.googlePlaceId.trim()
    const saved = (originalDoc as { googlePlaceId?: unknown } | undefined)?.googlePlaceId
    if (id === saved) return data

    let result: PlaceResult | { error: string }
    try {
      result = await lookup(id)
    } catch {
      return data
    }
    if ('error' in result) return data

    data.googlePlaceId = id
    data.location = result.location
    data.mapUrl = result.mapUrl
    data.address = result.address
    data.region = result.region
    data.town = result.town
    data.townAr = result.townAr
    data.townSlug = result.townSlug
    return data
  }

export const fillLocationFromPlace = makeFillLocationFromPlace(lookupPlace)
