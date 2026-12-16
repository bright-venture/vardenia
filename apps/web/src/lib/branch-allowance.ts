/**
 * The branches an owner has added for one brand (brands and branches PRD,
 * 11 December 2026). Pure: the partner Add-ons page lists them. Every new
 * branch is a paid add-on since 16 December 2026 (no free branches); older
 * free ones keep showing as free.
 *
 * Counted per owner per brand. A branch belongs to the brand it was given on
 * publish; a branch still in review belongs to the brand of the restaurant it
 * was added from, or, when that restaurant has no brand yet, to that
 * restaurant. So an owner's branches of "Bella" stay together whether or not
 * the Bella brand exists yet, and a franchisee's branches are never listed
 * with another owner's.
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
}

export function allowanceFor(owned: readonly OwnedListing[], key: string): FamilyAllowance {
  const byId = new Map(owned.map((listing) => [String(listing.id), listing]))
  const branches = owned.filter(
    (listing) => countsAsBranch(listing) && familyKey(listing, byId) === key,
  )
  return { key, branches }
}

/** Every brand (or unbranded restaurant) an owner runs, with its allowance. */
export function allowances(owned: readonly OwnedListing[]): FamilyAllowance[] {
  const byId = new Map(owned.map((listing) => [String(listing.id), listing]))
  const keys: string[] = []
  for (const listing of owned) {
    const key = familyKey(listing, byId)
    if (!keys.includes(key)) keys.push(key)
  }
  return keys.map((key) => allowanceFor(owned, key))
}
