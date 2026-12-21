import { resolvePlace, type GoogleDetails, type PlaceResult } from '@vardenia/core'

/**
 * Read one place from Google (Places API, New) on the server.
 *
 * The browser only ever sends a place id; coordinates, address, region and city
 * come from here, so nothing a form posts can invent them. The field mask asks
 * for the five fields used and nothing more, which keeps the request in the
 * cheapest billing tier. It never throws: a missing key or a Google failure is
 * `unavailable`, and the forms then fall back to filling the place by hand.
 */

export type LookupError = 'unavailable' | 'bad-id' | 'outside-lebanon'

const FIELDS = 'id,location,formattedAddress,googleMapsUri,addressComponents'

/** A place id is letters, digits, `_` and `-`; nothing that could alter the path. */
export function placeIdProblem(id: string): string | null {
  return /^[A-Za-z0-9_-]{10,300}$/.test(id) ? null : 'Not a place id.'
}

/**
 * The same place's address in Arabic, for the town's Arabic name on the website.
 * Only the address parts, so it bills as the cheapest read; a failure is no
 * Arabic, never a failed lookup.
 */
async function arabicParts(
  fetcher: typeof fetch,
  id: string,
  key: string,
): Promise<Pick<GoogleDetails, 'addressComponents'> | null> {
  try {
    const response = await fetcher(
      `https://places.googleapis.com/v1/places/${id}?languageCode=ar`,
      {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'addressComponents' },
      },
    )
    return response.ok
      ? ((await response.json()) as Pick<GoogleDetails, 'addressComponents'>)
      : null
  } catch {
    return null
  }
}

export async function lookupPlace(
  id: string,
  options: { key?: string; fetcher?: typeof fetch; sessionToken?: string } = {},
): Promise<PlaceResult | { error: LookupError }> {
  if (placeIdProblem(id)) return { error: 'bad-id' }
  const key = (options.key ?? process.env.GOOGLE_MAPS_SERVER_KEY ?? '').trim()
  if (!key) return { error: 'unavailable' }
  const fetcher = options.fetcher ?? fetch
  const token = /^[A-Za-z0-9-]{8,64}$/.test(options.sessionToken ?? '')
    ? `&sessionToken=${options.sessionToken}`
    : ''
  try {
    const response = await fetcher(
      // The search box's session token, when valid, makes the searches and this
      // read one billed session instead of separate requests.
      `https://places.googleapis.com/v1/places/${id}?languageCode=en${token}`,
      { headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS } },
    )
    if (!response.ok) return { error: 'unavailable' }
    const details = (await response.json()) as GoogleDetails
    const place = resolvePlace(details)
    if ('error' in place) return place
    return resolvePlace(details, await arabicParts(fetcher, id, key))
  } catch {
    return { error: 'unavailable' }
  }
}
