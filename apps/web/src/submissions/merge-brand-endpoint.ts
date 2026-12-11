import type { Endpoint } from 'payload'
import { mergeBrands } from '../lib/brand-merge'
import { json, readActionBody } from './action-body'

/**
 * `POST /api/merge-brand` - merge one restaurant brand into another (brands
 * and branches PRD, step 4). Body (strict): { fromId, intoId }. Staff only,
 * checked inside lib/brand-merge (Payload applies no collection access to a
 * custom endpoint). Answers { ok, moved, into } or { error, code }.
 */
export const mergeBrandEndpoint: Endpoint = {
  path: '/merge-brand',
  method: 'post',
  handler: async (req) => {
    const read = await readActionBody(req, ['fromId', 'intoId'])
    if (!read.ok) return read.response
    const outcome = await mergeBrands({
      payload: req.payload,
      user: req.user,
      fromId: read.body.fromId,
      intoId: read.body.intoId,
    })
    return outcome.ok
      ? json({ ok: true, moved: outcome.moved, into: outcome.into })
      : json({ error: outcome.message, code: outcome.code }, outcome.status)
  },
}
