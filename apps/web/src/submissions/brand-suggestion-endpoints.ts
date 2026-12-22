import type { Endpoint } from 'payload'
import { createSeparateBrand, suggestBrands } from '../lib/brand-suggestion'
import { json, readActionBody } from './action-body'

/**
 * The brand choice panel of an unpublished listing (components/admin/
 * BrandSuggestion). Staff only, checked inside lib/brand-suggestion (Payload
 * applies no collection access to a custom endpoint).
 *
 * `GET /api/brand-suggestions?listing=12` answers { name, brands }.
 * `POST /api/separate-brand` { listingId } makes a brand of its own and
 * answers { ok, brand }.
 */
export const brandSuggestionsEndpoint: Endpoint = {
  path: '/brand-suggestions',
  method: 'get',
  handler: async (req) => {
    const outcome = await suggestBrands(req, req.searchParams.get('listing'))
    return outcome.ok
      ? json({ name: outcome.name, brands: outcome.brands })
      : json({ error: outcome.message }, outcome.status)
  },
}

export const separateBrandEndpoint: Endpoint = {
  path: '/separate-brand',
  method: 'post',
  handler: async (req) => {
    const read = await readActionBody(req, ['listingId'])
    if (!read.ok) return read.response
    const outcome = await createSeparateBrand(req, read.body.listingId)
    return outcome.ok
      ? json({ ok: true, brand: outcome.brand })
      : json({ error: outcome.message }, outcome.status)
  },
}
