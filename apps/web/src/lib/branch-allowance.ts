/**
 * How many branches an owner has used for one brand (brands and branches PRD,
 * 11 December 2026). Pure: lib/branches decides from it whether a new branch is
 * free or a paid add-on, and the partner Add-ons page shows it.
 *
 * Counted per owner per brand. A branch belongs to the brand it was given on
 * publish; a branch still in review belongs to the brand of the restaurant it
 * was added from, or, when that restaurant has no brand yet, to that
 * restaurant. So an owner's first two branches of "Bella" are free whether or
 * not the Bella brand exists yet, and a franchisee's branches never count
 * against another owner's.
 *
 * Only branches added from the dashboard count (they carry `branchOf`), and
 * not those that were turned down or never paid: rejected, lapsed, abandoned.
 */

export interface OwnedListing {
  id: number | string
  name?: unknown
  brand?: unknown
  branchOf?: unknown
  _status?: unknown
  contractEndsAt?: unknown
  submission?: { status?: unknown; plan?: unknown } | null
}

const CLOSED = new Set(['rejected', 'lapsed', 'abandoned'])

export const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? String(id) : null
}

/**
 * The brand a listing counts under: its own brand, else (for a branch in
 * review) its source's brand, else the source itself. 'b:<brand id>' or
 * 'l:<listing id>'.
 */
export function familyKey(listing: OwnedListing, byId: ReadonlyMap<string, OwnedListing>): string {
  const brand = idOf(listing.brand)
  if (brand !== null) return `b:${brand}`
  const sourceId = idOf(listing.branchOf)
  if (sourceId === null) return `l:${String(listing.id)}`
  const source = byId.get(sourceId)
  const sourceBrand = source ? idOf(source.brand) : null
  return sourceBrand !== null ? `b:${sourceBrand}` : `l:${sourceId}`
}

/** Whether a listing is a dashboard branch that still counts. */
export function countsAsBranch(listing: OwnedListing): boolean {
  if (idOf(listing.branchOf) === null) return false
  const status = listing.submission?.status
  return !(typeof status === 'string' && CLOSED.has(status))
}

export interface FamilyAllowance {
  key: string
  /** Branches added from the dashboard that count, oldest first. */
  branches: OwnedListing[]
  /** Free branches used, at most `free`. */
  freeUsed: number
  free: number
  /** Branches beyond the free ones (paid add-ons). */
  extra: number
  /** Whether the next branch added to this brand is a paid add-on. */
  nextIsPaid: boolean
}

export function allowanceFor(
  owned: readonly OwnedListing[],
  key: string,
  free: number,
): FamilyAllowance {
  const byId = new Map(owned.map((listing) => [String(listing.id), listing]))
  const branches = owned.filter(
    (listing) => countsAsBranch(listing) && familyKey(listing, byId) === key,
  )
  return {
    key,
    branches,
    freeUsed: Math.min(branches.length, free),
    free,
    extra: Math.max(0, branches.length - free),
    nextIsPaid: branches.length >= free,
  }
}

/** Every brand (or unbranded restaurant) an owner runs, with its allowance. */
export function allowances(owned: readonly OwnedListing[], free: number): FamilyAllowance[] {
  const byId = new Map(owned.map((listing) => [String(listing.id), listing]))
  const keys: string[] = []
  for (const listing of owned) {
    const key = familyKey(listing, byId)
    if (!keys.includes(key)) keys.push(key)
  }
  return keys.map((key) => allowanceFor(owned, key, free))
}
