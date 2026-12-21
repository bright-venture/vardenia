import type { Payload } from 'payload'

/**
 * The Google Maps reminder of the partner dashboard (21 December 2026).
 *
 * A listing is published without a website location (core website-location):
 * the owner picks it on Google Maps in Listing details. Until a listing has its
 * pin and website region, guests get no map or directions and the directory's
 * region and city filters do not find it, so every dashboard page shows a
 * reminder that links to the Address and map section.
 */

export interface PinGap {
  id: number
  name: string
}

interface PinRow {
  id: number
  name?: unknown
  location?: unknown
  region?: unknown
}

/** Whether a listing still waits for its place on Google Maps. */
export const needsPin = (row: Pick<PinRow, 'location' | 'region'>): boolean =>
  !row.location || !row.region

/** The owner's listings with no place picked on Google Maps yet, in id order. */
export async function listingsNeedingPin(
  payload: Payload,
  businessIds: readonly (number | string)[],
): Promise<PinGap[]> {
  const ids = businessIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
  if (ids.length === 0) return []
  const result = await payload.find({
    collection: 'businesses',
    where: { id: { in: ids } },
    limit: ids.length,
    pagination: false,
    depth: 0,
    // The owner's own listings, read with their ids from the session.
    overrideAccess: true,
    sort: 'id',
    select: { name: true, location: true, region: true },
  })
  return (result.docs as unknown as PinRow[])
    .filter(needsPin)
    .map((row) => ({ id: row.id, name: String(row.name ?? '') }))
}
