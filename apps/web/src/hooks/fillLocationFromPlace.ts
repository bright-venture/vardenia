import type { CollectionBeforeValidateHook } from 'payload'
import type { PlaceResult } from '@vardenia/core'
import { lookupPlace } from '../lib/google-places'

/**
 * Fill a listing from the Google place it was picked from.
 *
 * Runs only when the write carries a `googlePlaceId` that differs from the
 * saved one. The place is read again here, on the server (lib/google-places),
 * so a point, region or city posted by the browser is overwritten, never
 * trusted. A failed lookup, or a place outside Lebanon, leaves the write
 * exactly as it was: the editor can still fill the place by hand.
 *
 * Region and city follow the rule in core resolvePlace: the city is null when
 * Google's is not in our list; the region stays as chosen when Google could not
 * name one. A listing that came from a magazine form (it has a submission) keeps
 * its governorate and city whatever the place says, because the magazine prints
 * its own: only the point, map link and address are filled.
 *
 * After fillLocationFromMapUrl, so the picked place wins over a link typed in
 * the same write.
 */
type Lookup = (id: string) => Promise<PlaceResult | { error: string }>

/** A magazine form (plan 'magazine', or a form sent before plans existed). A website-only listing is not. */
const hasSubmission = (doc: unknown) => {
  const s = (doc as { submission?: { status?: unknown; plan?: unknown } } | undefined)?.submission
  return Boolean(s && s.status && s.plan !== 'website')
}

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
    if (!hasSubmission(originalDoc) && !hasSubmission(data)) {
      if (result.governorate) data.governorate = result.governorate
      data.city = result.city
    }
    return data
  }

export const fillLocationFromPlace = makeFillLocationFromPlace(lookupPlace)
