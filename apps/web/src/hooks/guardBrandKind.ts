import { APIError } from 'payload'
import type { CollectionBeforeChangeHook } from 'payload'
import { brandKindOf } from '@vardenia/core'

/**
 * One kind of place per brand (11 December 2026, when every service could
 * have branches): a hotel brand holds hotels, a restaurant brand restaurants.
 * The kind is the listing's category (core brandKindOf).
 *
 * Runs before the save, after hooks/brandBranchOnPublish has chosen a
 * branch's brand, whenever a listing's brand or category changes: if another
 * listing of the brand (the trash included) is of a different kind, the save
 * stops and says so.
 */

const idOf = (value: unknown): number | null => {
  const raw = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  const n = Number(raw)
  return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n) ? n : null
}

const has = (data: object, key: string) => Object.prototype.hasOwnProperty.call(data, key)

export const guardBrandKind: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (!data) return data
  const brand = idOf(has(data, 'brand') ? data.brand : originalDoc?.brand)
  if (brand === null) return data
  const category = has(data, 'category') ? data.category : originalDoc?.category
  const brandChanged = has(data, 'brand') && brand !== idOf(originalDoc?.brand)
  const categoryChanged = has(data, 'category') && data.category !== originalDoc?.category
  if (!brandChanged && !categoryChanged) return data

  const kind = brandKindOf(category)
  if (kind === null) return data
  const others = await req.payload.find({
    collection: 'businesses',
    where: {
      and: [
        { brand: { equals: brand } },
        { category: { not_equals: kind } },
        ...(originalDoc?.id !== undefined ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    },
    select: { name: true },
    limit: 1,
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })
  const other = others.docs[0] as { name?: unknown } | undefined
  if (other) {
    throw new APIError(
      `This brand holds another kind of place (${String(other.name ?? 'a listing')}). One brand holds one kind: choose or create a brand for this kind.`,
      400,
      null,
      true,
    )
  }
  return data
}
