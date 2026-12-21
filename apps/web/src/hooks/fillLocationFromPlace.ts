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
 * Google names no region or town, what the write carries is kept (chosen or
 * typed in the form); with nothing there either, the field stays empty and the
 * listing cannot be published until someone fills it.
 *
 * After fillLocationFromMapUrl, so the picked place wins over a link typed in
 * the same write. Before fillWebsiteLocation, which makes a kept typed town whole.
 */
type Lookup = (id: string) => Promise<PlaceResult | { error: string }>

const ARABIC = /[\u0600-\u06FF]/
const sent = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

export const makeFillLocationFromPlace =
  (lookup: Lookup): CollectionBeforeValidateHook =>
  async ({ data, originalDoc }) => {
    if (!data || typeof data.googlePlaceId !== 'string' || data.googlePlaceId.trim() === '')
      return data
    const id = data.googlePlaceId.trim()
    const before = (originalDoc ?? {}) as {
      googlePlaceId?: unknown
      address?: unknown
      town?: unknown
    }
    if (id === before.googlePlaceId) return data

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
    // Some places have only Arabic on Google, even read in English (21 December
    // 2026, Brummana High School): the form then sends the English suggestion
    // as the address, and the owner types the town Google could not name. Keep
    // those rather than Google's Arabic or nothing; hooks/fillWebsiteLocation
    // then makes the typed town whole, as for any town written by hand. Only
    // when it differs from the saved one: the admin picker sends the previous
    // place's address and town unchanged, and those must not stay.
    const fresh = (value: unknown, saved: unknown) => {
      const text = sent(value)
      return text !== null && text !== sent(saved) ? text : null
    }
    const address = fresh(data.address, before.address)
    data.address =
      ARABIC.test(result.address) && address && !ARABIC.test(address) ? address : result.address
    data.region = result.region ?? sent(data.region)
    if (result.town !== null || !fresh(data.town, before.town)) {
      data.town = result.town
      data.townAr = result.townAr
      data.townSlug = result.townSlug
    }
    return data
  }

export const fillLocationFromPlace = makeFillLocationFromPlace(lookupPlace)
