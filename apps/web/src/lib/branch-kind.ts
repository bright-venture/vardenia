/**
 * Telling a partner's branch apart from the listings the public forms send
 * (brands and branches PRD, step 1, 11 December 2026). Pure, so the hooks, the
 * admin panels and the dashboard read it the same way.
 *
 * A branch carries `branchOf`, the restaurant it was added from. Branches sent
 * before that field existed are recognised by what only the branch flow wrote
 * together: a brand from birth, a submission date, no magazine issue and no
 * form plan (the public forms always set `submission.plan`, and older magazine
 * forms an issue).
 *
 * Within the free allowance (core FREE_BRANCHES_PER_BRAND per owner per brand)
 * a branch is free: it skips the paid-form rules and has no contract end. An
 * extra branch is paid like a website-only listing (`submission.plan:
 * 'website'`, the Settings extra branch price), so the payment panel and its
 * rules handle it unchanged.
 */

export interface BranchLike {
  branchOf?: unknown
  brand?: unknown
  issue?: unknown
  submission?: { plan?: unknown; submittedAt?: unknown } | null
}

const present = (value: unknown) =>
  value !== null &&
  value !== undefined &&
  value !== '' &&
  !(Array.isArray(value) && value.length === 0)

/** Whether a listing was added by its owner as a branch of another. */
export function isBranchListing(doc: BranchLike | null | undefined): boolean {
  if (!doc) return false
  if (present(doc.branchOf)) return true
  return (
    present(doc.brand) &&
    !present(doc.issue) &&
    present(doc.submission?.submittedAt) &&
    !present(doc.submission?.plan)
  )
}

/** A branch within the free allowance: no payment, no contract end. */
export function isFreeBranch(doc: BranchLike | null | undefined): boolean {
  return isBranchListing(doc) && doc?.submission?.plan !== 'website'
}

/** A branch beyond the free allowance, paid as a yearly add-on. */
export function isPaidBranch(doc: BranchLike | null | undefined): boolean {
  return isBranchListing(doc) && doc?.submission?.plan === 'website'
}

/**
 * A brand name reduced for comparing: no accents, no case, no spaces or
 * punctuation. "Burger King", "BURGER-KING" and "Burgér King" are one.
 */
export function brandKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * Whether an existing brand looks like the one a restaurant would get: the
 * same name, or the restaurant's name starts with it ("Burger King Beit Mery"
 * and the brand "Burger King"), or the other way round. Very short names
 * (under 3 letters) only match exactly.
 */
export function isSimilarBrand(brandName: string, restaurantName: string): boolean {
  const brand = brandKey(brandName)
  const restaurant = brandKey(restaurantName)
  if (!brand || !restaurant) return false
  if (brand === restaurant) return true
  if (brand.length < 3 || restaurant.length < 3) return false
  return restaurant.startsWith(brand) || brand.startsWith(restaurant)
}

/**
 * The brand a place gets on its first publish (11 December 2026: every place
 * is the first branch of its own brand): its name without a trailing town, so
 * "Cedar House Batroun" makes the brand "Cedar House" and its next branch in
 * Jbeil reads right under it. `towns` are the place's city and region names;
 * a name that is only a town is kept whole.
 */
export function brandNameFor(name: string, towns: readonly string[]): string {
  const full = name.trim().replace(/\s+/g, ' ')
  let out = full
  for (const town of towns) {
    const t = town.trim()
    if (!t) continue
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`[\\s,|\\-\u2013]+${escaped}$`, 'iu')
    const cut = out.replace(re, '').trim()
    if (cut && cut !== out) out = cut
  }
  return out || full
}
