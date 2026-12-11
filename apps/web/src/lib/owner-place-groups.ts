import type { BrandGroup } from './brands'

/**
 * The Branches tab's list (11 December 2026, every place a brand's first
 * branch): one group per brand, its main place first and its branches after.
 *
 * A branch still in review has no brand yet; it shows under the brand of the
 * place it was added from. A new place not yet published has no brand either;
 * it heads a group of its own (its brand is made when the team publishes it),
 * with any branch added from it.
 */

interface PlaceLike {
  id: number
  name: string
  brandId: number | null
  branchOf: number | null
}

export interface PlaceGroup<L> {
  /** The brand's name, or the place's own while its brand is not made yet. */
  title: string
  /** True while the brand does not exist yet. */
  pending: boolean
  listings: L[]
}

export function placeGroups<L extends PlaceLike>(
  groups: readonly BrandGroup<L>[],
): PlaceGroup<L>[] {
  const out: PlaceGroup<L>[] = []
  const home = new Map<number, PlaceGroup<L>>()
  const loose: L[] = []
  for (const group of groups) {
    if (!group.brand) {
      loose.push(...group.listings)
      continue
    }
    const entry: PlaceGroup<L> = {
      title: group.brand.name,
      pending: false,
      listings: [...group.listings],
    }
    out.push(entry)
    for (const listing of entry.listings) home.set(listing.id, entry)
  }
  // Main places without a brand first, so their branches find them.
  for (const listing of loose.filter((l) => l.branchOf === null)) {
    const entry: PlaceGroup<L> = { title: listing.name, pending: true, listings: [listing] }
    out.push(entry)
    home.set(listing.id, entry)
  }
  for (const listing of loose.filter((l) => l.branchOf !== null)) {
    const entry = home.get(listing.branchOf!)
    if (entry) entry.listings.push(listing)
    else {
      const own: PlaceGroup<L> = { title: listing.name, pending: true, listings: [listing] }
      out.push(own)
      home.set(listing.id, own)
    }
  }
  for (const entry of out) {
    // The brand's first listing first, then the others oldest first.
    entry.listings.sort(
      (a, b) => Number(a.branchOf !== null) - Number(b.branchOf !== null) || a.id - b.id,
    )
  }
  return out
}
