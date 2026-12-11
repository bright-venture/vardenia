import { cache } from 'react'
import { cookies } from 'next/headers'
import { currentOwner, ownerListings, type OwnerListing } from './session'

/**
 * Which of an owner's places the dashboard shows (11 December 2026).
 *
 * An owner with two or more places gets a tab per place above the dashboard
 * tabs; Bookings, Business profile, Listing details, Rooms, Scans and
 * Statements then show only the chosen one. Branches and Add-ons stay
 * account-wide. The choice is a cookie set by GET /partner-data/place, which
 * only accepts a place the signed-in owner manages; anything else here falls
 * back to the first place, so a stale or forged cookie shows nothing extra.
 */

export const PLACE_COOKIE = 'vd-partner-place'

const DASHBOARD_PATH = /^\/(?:[a-z]{2}\/)?partner(?:\/[A-Za-z0-9/_-]*)?$/

/** Where GET /partner-data/place goes back to: a dashboard path, else /partner. */
export function safeNext(next: string | null): string {
  return next && DASHBOARD_PATH.test(next) ? next : '/partner'
}

/** The chosen place among `ordered` ids, or the first; null with fewer than two. */
export function pickPlace(ordered: readonly (string | number)[], chosen: string | undefined) {
  if (ordered.length < 2) return null
  const match = ordered.find((id) => String(id) === chosen)
  return String(match ?? ordered[0])
}

/** The chosen place's id, or null when the owner has one place (no scoping). */
export const selectedPlaceId = cache(async (): Promise<string | null> => {
  const owner = await currentOwner()
  if (!owner || owner.businessIds.length < 2) return null
  const listings = await ownerListings()
  const jar = await cookies()
  return pickPlace(
    listings.map((listing) => listing.id),
    jar.get(PLACE_COOKIE)?.value,
  )
})

/**
 * The ids the scoped tabs read: the chosen place, or every place the owner
 * manages when there is only one.
 */
export const placeIds = cache(async (): Promise<(string | number)[]> => {
  const owner = await currentOwner()
  if (!owner) return []
  const chosen = await selectedPlaceId()
  return chosen === null ? owner.businessIds : [chosen]
})

/** The owner's listings narrowed to the chosen place. */
export const placeListings = cache(async (): Promise<OwnerListing[]> => {
  const [listings, chosen] = await Promise.all([ownerListings(), selectedPlaceId()])
  return chosen === null ? listings : listings.filter((listing) => String(listing.id) === chosen)
})

/** Rows of any of the owner's listings, narrowed to the chosen place. */
export function inPlace<T extends { id: number | string }>(
  rows: readonly T[],
  ids: readonly (string | number)[],
): T[] {
  const keep = new Set(ids.map(String))
  return rows.filter((row) => keep.has(String(row.id)))
}
