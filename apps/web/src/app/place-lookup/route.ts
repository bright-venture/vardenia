import { lookupPlace } from '../../lib/google-places'
import { withRateLimit } from '../../lib/rate-limit'

/**
 * What a Google place id means for a listing: its point, map link, address,
 * region and city, read from Google on the server (lib/google-places).
 *
 * Public, because the add-a-place and partner forms call it, so it is rate
 * limited. Nothing is stored here; the forms and the save hooks do that, and
 * the save hooks look the place up again themselves.
 */
export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const GET = withRateLimit(async (request: Request) => {
  const params = new URL(request.url).searchParams
  const id = params.get('id') ?? ''
  const result = await lookupPlace(id, { sessionToken: params.get('token') ?? '' })
  if (!('error' in result)) return json({ ok: true, place: result })
  if (result.error === 'unavailable') {
    return json({ ok: false, error: result.error, message: 'Place search is unavailable.' }, 503)
  }
  if (result.error === 'outside-lebanon') {
    return json({ ok: false, error: result.error, message: 'That place is outside Lebanon.' }, 422)
  }
  return json({ ok: false, error: result.error, message: 'Choose a place from the list.' }, 400)
}, 120)
