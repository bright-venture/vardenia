import { cache } from 'react'
import { getPayload } from 'payload'
import { can, tierOf } from '@vardenia/core'
import config from '../payload.config'
import { currentOwner } from './session'

/**
 * The photos an owner sees and changes on Listing details (9 December 2026,
 * components/partner/ListingPhotos). Server only.
 *
 * The main photo, the logo and the gallery of each of the owner's listings,
 * read one level deep for their addresses, with the tier's gallery limit. The
 * writes go through the ordinary listing update, where
 * hooks/guardPartnerListingWrite lets an owner name only photos already on
 * the listing or uploaded by themselves (lib/partner-media).
 */

export interface OwnerPhoto {
  id: number
  url: string
}

export interface OwnerListingPhotos {
  id: number
  name: string
  hero: OwnerPhoto | null
  logo: OwnerPhoto | null
  gallery: OwnerPhoto[]
  /** How many gallery photos the listing's tier shows; the rest stay hidden. */
  galleryLimit: number
}

/** A populated media row as a small preview: its thumbnail when there is one. */
export function toOwnerPhoto(value: unknown): OwnerPhoto | null {
  if (typeof value !== 'object' || value === null) return null
  const row = value as {
    id?: unknown
    url?: unknown
    sizes?: { thumbnail?: { url?: unknown } | null } | null
  }
  if (typeof row.id !== 'number') return null
  const thumb = row.sizes?.thumbnail?.url
  const url =
    typeof thumb === 'string' && thumb ? thumb : typeof row.url === 'string' ? row.url : ''
  return url ? { id: row.id, url } : null
}

export const ownerListingPhotos = cache(async (): Promise<OwnerListingPhotos[]> => {
  const owner = await currentOwner()
  if (!owner || owner.businessIds.length === 0) return []
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'businesses',
    where: { id: { in: owner.businessIds } },
    limit: owner.businessIds.length,
    depth: 1,
    // The owner's own listings, by the ids on their account.
    overrideAccess: true,
    sort: 'name',
    select: { name: true, tier: true, heroImage: true, logo: true, gallery: true },
  })
  return result.docs.map((doc) => {
    const row = doc as unknown as {
      id: number
      name?: unknown
      tier?: unknown
      heroImage?: unknown
      logo?: unknown
      gallery?: unknown
    }
    return {
      id: row.id,
      name: typeof row.name === 'string' ? row.name : '',
      hero: toOwnerPhoto(row.heroImage),
      logo: toOwnerPhoto(row.logo),
      gallery: (Array.isArray(row.gallery) ? row.gallery : [])
        .map(toOwnerPhoto)
        .filter((photo): photo is OwnerPhoto => photo !== null),
      galleryLimit: can(tierOf(row.tier ?? 'silver'), 'galleryLimit'),
    }
  })
})
