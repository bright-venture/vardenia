import type { Payload } from 'payload'
import { PHOTO_LATER_STATUSES, openPhotoLink, photosMissing } from './place-photo-later'

/**
 * The photo step of the partner dashboard (8 December 2026).
 *
 * A website-only listing may be published before the owner sent its logo and
 * main photo (hooks/linkPartnerOnPublish). Every time the owner opens the
 * dashboard, a full-screen step asks for them (components/partner/PhotosStep)
 * until both are on the listing. "Add photos now" opens the same phone upload
 * page as the emailed photo link; "Not now" closes the step for this visit.
 */

export interface PhotoGap {
  id: number
  name: string
}

interface GapRow {
  id: number
  name?: unknown
  logo?: unknown
  heroImage?: unknown
  submission?: { status?: string | null } | null
}

/** Whether a listing still waits for photos the owner can add through the link. */
export const needsPhotos = (row: GapRow): boolean =>
  photosMissing(row) && PHOTO_LATER_STATUSES.has(row.submission?.status ?? '')

/** The owner's listings still missing the logo or the main photo, in id order. */
export async function listingsNeedingPhotos(
  payload: Payload,
  businessIds: readonly (number | string)[],
): Promise<PhotoGap[]> {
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
    select: { name: true, logo: true, heroImage: true, submission: { status: true } },
  })
  return (result.docs as unknown as GapRow[])
    .filter(needsPhotos)
    .map((row) => ({ id: row.id, name: String(row.name ?? '') }))
}

export type OwnerPhotoLinkOutcome =
  { ok: true; url: string } | { ok: false; status: 404 | 409; code: 'not-found' | 'not-needed' }

/**
 * A new photo link for one of the owner's listings, the address of the upload
 * page. Only for a listing on the owner's account that still needs photos.
 * Like Resend photo link, it ends the earlier link: only the newest works.
 */
export async function openOwnerPhotoLink(args: {
  payload: Payload
  businessIds: readonly (number | string)[]
  businessId: number
  locale?: string
}): Promise<OwnerPhotoLinkOutcome> {
  const { payload, businessId } = args
  if (!args.businessIds.map(String).includes(String(businessId))) {
    return { ok: false, status: 404, code: 'not-found' }
  }
  const row = (await payload
    .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
    .catch(() => null)) as GapRow | null
  if (!row) return { ok: false, status: 404, code: 'not-found' }
  if (!needsPhotos(row)) return { ok: false, status: 409, code: 'not-needed' }
  const link = await openPhotoLink({
    payload,
    businessId,
    business: row,
    ...(args.locale ? { locale: args.locale } : {}),
  })
  return { ok: true, url: link.url }
}
