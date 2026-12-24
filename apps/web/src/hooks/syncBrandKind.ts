import type { PayloadRequest } from 'payload'
import { brandKindOf } from '@vardenia/core'

/**
 * Keeps `brands.kind` (22 December 2026) equal to the category of the brand's
 * listings, so the Brands list can show it and be filtered by it. One brand
 * holds one kind (hooks/guardBrandKind), so any listing says it.
 *
 * Runs after a listing save. Only a new listing, or a change of brand or
 * category, looks at the brand; it is written only when the stored kind is
 * wrong, on the save's own `req` so it joins its transaction. `find`, not
 * `findByID`: a missing brand is an empty answer, never an error that would
 * roll back the save.
 */
const idOf = (value: unknown): number | string | null => {
  if (typeof value === 'number' || typeof value === 'string') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? id : null
}

type Listing = { brand?: unknown; category?: unknown } | null | undefined

export async function syncBrandKind(args: {
  doc: Listing
  previousDoc?: Listing
  operation?: 'create' | 'update'
  req: PayloadRequest
}): Promise<Listing> {
  const { doc, previousDoc, operation, req } = args
  const brand = idOf(doc?.brand)
  const kind = brandKindOf(doc?.category)
  if (brand === null || kind === null) return doc
  const relevant =
    operation === 'create' ||
    brand !== idOf(previousDoc?.brand) ||
    doc?.category !== previousDoc?.category
  if (!relevant) return doc

  const found = await req.payload.find({
    collection: 'brands',
    where: { id: { equals: brand } },
    select: { kind: true },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const current = found.docs[0] as { kind?: unknown } | undefined
  if (!current || current.kind === kind) return doc
  await req.payload.update({
    collection: 'brands',
    id: brand,
    data: { kind } as never,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}
