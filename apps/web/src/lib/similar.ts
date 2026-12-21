import { NEARBY_RADIUS_KM, distanceKm, type NearbyPick, type Placed } from './nearby'

/**
 * "More like this" at the foot of a listing (21 December 2026), scored the way
 * the big travel sites start: by what a place is like and where it is.
 *
 * lib/nearby ranked by distance alone. A place is now scored on:
 *
 * - where it is: closer scores higher, within NEARBY_RADIUS_KM; else the same
 *   town, then the same region;
 * - what it offers: the share of amenities the two have in common;
 * - its price level: the closer, the better;
 * - whether it has a photo, which is what makes a card worth clicking;
 * - its tier, lightly, as the directory orders listings.
 *
 * Places of the same kind come first, as before (a sushi bar for a sushi bar),
 * and the listing's own brand is left out (its branches have their own page),
 * with at most one place per other brand, so a chain cannot fill the row.
 *
 * Pure: the candidates arrive in directory order and the caller fetches them;
 * equal scores keep that order.
 */

export interface Similar extends Placed {
  amenities?: readonly string[] | null
  priceRange?: string | null
  hasPhoto?: boolean
  tier?: string | null
  brand?: number | null
}

const TIER_BONUS: Record<string, number> = { platinum: 0.3, gold: 0.2, silver: 0.1 }

const point = (value: Placed['location']) => {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [lng, lat] = value
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null
}

/** How close two places are, 0 to 3, with the distance when both have a pin. */
function closeness(a: Similar, b: Similar): { score: number; km: number | null; near: boolean } {
  const here = point(a.location)
  const there = point(b.location)
  const km = here && there ? distanceKm(here, there) : null
  if (km !== null && km <= NEARBY_RADIUS_KM) {
    return { score: 1.5 + 1.5 * (1 - km / NEARBY_RADIUS_KM), km, near: true }
  }
  if (a.city && a.city === b.city) return { score: 2, km, near: true }
  if (a.governorate && a.governorate === b.governorate) return { score: 1, km, near: true }
  return { score: 0, km, near: false }
}

/** The share of amenities two places have in common, 0 to 1. */
function sharedAmenities(a: Similar, b: Similar): number {
  const mine = new Set(a.amenities ?? [])
  const theirs = new Set(b.amenities ?? [])
  if (mine.size === 0 || theirs.size === 0) return 0
  let both = 0
  for (const amenity of mine) if (theirs.has(amenity)) both++
  return both / new Set([...mine, ...theirs]).size
}

/** How close two price levels are, 0 to 1; nothing when either is unknown. */
function priceMatch(a: Similar, b: Similar): number {
  const mine = Number(a.priceRange)
  const theirs = Number(b.priceRange)
  if (!mine || !theirs) return 0
  return 1 - Math.abs(mine - theirs) / 3
}

export function rankSimilar(subject: Similar, candidates: Similar[], count = 3): NearbyPick[] {
  const kinds = subject.subcategories ?? []
  const sameKind = (c: Similar) => kinds.some((kind) => c.subcategories?.includes(kind))
  const available = candidates.filter(
    (c) => c.id !== subject.id && (subject.brand == null || c.brand !== subject.brand),
  )
  const matches = kinds.length ? available.filter(sameKind) : []
  const pool = matches.length ? matches : available

  const scored = pool
    .map((candidate, index) => {
      const where = closeness(subject, candidate)
      const score =
        where.score +
        1.5 * sharedAmenities(subject, candidate) +
        priceMatch(subject, candidate) +
        (candidate.hasPhoto ? 0.5 : 0) +
        (TIER_BONUS[candidate.tier ?? ''] ?? 0)
      return { candidate, index, score, where }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)

  const brands = new Set<number>()
  const picked: NearbyPick[] = []
  for (const { candidate, where } of scored) {
    if (candidate.brand != null) {
      if (brands.has(candidate.brand)) continue
      brands.add(candidate.brand)
    }
    picked.push({ id: candidate.id, km: where.km, near: where.near })
    if (picked.length === count) break
  }
  return picked
}

/**
 * The categories worth suggesting near a place of another (21 December 2026):
 * somewhere to eat and something to see near a hotel, and so on.
 */
export const NEAR_HERE: Readonly<Record<string, readonly string[]>> = {
  hospitality: ['food-and-beverage', 'tourism'],
  'food-and-beverage': ['hospitality', 'tourism'],
  tourism: ['food-and-beverage', 'hospitality'],
  lifestyle: ['food-and-beverage'],
}

/**
 * Places of other categories that are really near, nearest first: within the
 * radius when both have a pin, else in the same town. Never the listing's own
 * brand, and one place per brand.
 */
export function rankNearHere(subject: Similar, candidates: Similar[], count = 3): NearbyPick[] {
  const here = point(subject.location)
  const near = candidates
    .filter((c) => c.id !== subject.id && (subject.brand == null || c.brand !== subject.brand))
    .map((candidate, index) => {
      const there = point(candidate.location)
      const km = here && there ? distanceKm(here, there) : null
      const close =
        km !== null ? km <= NEARBY_RADIUS_KM : !!subject.city && candidate.city === subject.city
      return { candidate, index, km, close }
    })
    .filter((entry) => entry.close)
    // Nearest first; a same-town place without a pin after the pinned ones.
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.index - b.index)

  const brands = new Set<number>()
  const picked: NearbyPick[] = []
  for (const { candidate, km } of near) {
    if (candidate.brand != null) {
      if (brands.has(candidate.brand)) continue
      brands.add(candidate.brand)
    }
    picked.push({ id: candidate.id, km, near: true })
    if (picked.length === count) break
  }
  return picked
}
