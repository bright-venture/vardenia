/**
 * The browser side of the place search: suggestions as the user types, from
 * Google's Places Autocomplete (New), limited to Lebanon. Only a place id and a
 * label come back; the place itself is read on the server (/place-lookup), so
 * nothing here can set a listing's coordinates, region or city.
 */

export interface Suggestion {
  placeId: string
  label: string
}

export const MIN_QUERY = 3

export async function fetchSuggestions(
  query: string,
  options: { key: string; token: string; language?: string; fetcher?: typeof fetch },
): Promise<Suggestion[]> {
  const text = query.trim()
  if (text.length < MIN_QUERY || !options.key) return []
  const fetcher = options.fetcher ?? fetch
  try {
    const response = await fetcher('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': options.key },
      body: JSON.stringify({
        input: text,
        includedRegionCodes: ['lb'],
        languageCode: options.language ?? 'en',
        sessionToken: options.token,
      }),
    })
    if (!response.ok) return []
    const data = (await response.json()) as {
      suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string } } }[]
    }
    return (data.suggestions ?? []).flatMap((s) => {
      const p = s.placePrediction
      return p?.placeId && p.text?.text ? [{ placeId: p.placeId, label: p.text.text }] : []
    })
  } catch {
    return []
  }
}
