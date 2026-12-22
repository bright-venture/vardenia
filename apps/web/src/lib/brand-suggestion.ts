import type { PayloadRequest } from 'payload'
import { MAX_BRANCHES_PER_BRAND, brandKindOf, canHaveBrand } from '@vardenia/core'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { isStaffUser } from '../access'
import { brandSource, ownBrandName, similarBrands } from '../hooks/brandBranchOnPublish'
import { freeSlug, slugBase } from './branches'
import { cityLabel, governorateLabel } from './labels'

/**
 * The brand choice of an unpublished listing (22 December 2026): the existing
 * brands its name looks like, for the team to confirm in one click
 * (components/admin/BrandSuggestion). The same rule that stops the publish
 * (hooks/brandBranchOnPublish) finds them. Never joined automatically: the
 * same name does not prove the same business, and a public form can send any.
 */

export interface SuggestedBrand {
  id: number
  name: string
  /** The brand's listings, drafts included, by name and town. */
  listings: { id: number; name: string; place: string }[]
  /** One of its listings has the same owner email as this one. */
  sameOwner: boolean
  /** It already holds as many listings as a brand can. */
  full: boolean
}

export type SuggestionOutcome =
  | { ok: true; name: string; brands: SuggestedBrand[] }
  | { ok: false; status: 400 | 403 | 404; message: string }

type Doc = Record<string, unknown> & { id: number }

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const idOf = (value: unknown): number | null => {
  const id = Number(value && typeof value === 'object' ? (value as { id?: unknown }).id : value)
  return Number.isInteger(id) && id > 0 ? id : null
}
const emailOf = (doc: Record<string, unknown>): string =>
  text((doc.submission as { ownerEmail?: unknown } | null | undefined)?.ownerEmail).toLowerCase()

async function readListing(req: PayloadRequest, listingId: unknown): Promise<Doc | null> {
  const id = idOf(listingId)
  if (id === null) return null
  return (await req.payload
    .findByID({
      collection: 'businesses',
      id,
      depth: 0,
      draft: true,
      locale: DEFAULT_LOCALE,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as Doc | null
}

/** The brand name a listing would get, or null when its brand is not to be chosen here. */
async function undecidedName(req: PayloadRequest, listing: Doc): Promise<string | null> {
  if (listing._status === 'published' || idOf(listing.brand) !== null) return null
  if (!canHaveBrand((listing.subcategories as string[] | undefined) ?? [])) return null
  const source = await brandSource(req, listing.branchOf)
  // A branch of a place that has a brand joins it by itself.
  if (idOf(source?.brand) !== null) return null
  return ownBrandName(listing, source) || null
}

export async function suggestBrands(
  req: PayloadRequest,
  listingId: unknown,
): Promise<SuggestionOutcome> {
  if (!isStaffUser(req.user)) return { ok: false, status: 403, message: 'Staff only.' }
  const listing = await readListing(req, listingId)
  if (!listing) return { ok: false, status: 404, message: 'That listing no longer exists.' }
  const name = await undecidedName(req, listing)
  if (name === null) return { ok: true, name: '', brands: [] }
  const similar = await similarBrands(req, name, brandKindOf(listing.category))
  if (similar.length === 0) return { ok: true, name, brands: [] }

  const found = await req.payload.find({
    collection: 'businesses',
    where: { brand: { in: similar.map((brand) => brand.id) } },
    select: {
      name: true,
      brand: true,
      city: true,
      governorate: true,
      town: true,
      submission: true,
    },
    pagination: false,
    limit: 1000,
    depth: 0,
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })
  const members = found.docs as unknown as Doc[]

  // Owned by the same person: sent with the same email, or in the partner
  // account of that email (a branch made by a form carries no email itself).
  const email = emailOf(listing)
  const owned = new Set<number>()
  if (email) {
    const partners = await req.payload.find({
      collection: 'business-users',
      where: { email: { equals: email } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const partner = partners.docs[0] as { businesses?: unknown[] | null } | undefined
    for (const business of partner?.businesses ?? []) {
      const id = idOf(business)
      if (id !== null) owned.add(id)
    }
  }

  return {
    ok: true,
    name,
    brands: similar.map((brand) => {
      const own = members.filter((doc) => idOf(doc.brand) === brand.id)
      return {
        id: brand.id,
        name: brand.name,
        listings: own.map((doc) => ({
          id: Number(doc.id),
          name: text(doc.name) || `#${doc.id}`,
          place:
            text(doc.town) ||
            cityLabel(text(doc.city), 'en') ||
            governorateLabel(text(doc.governorate), 'en'),
        })),
        sameOwner:
          email !== '' && own.some((doc) => emailOf(doc) === email || owned.has(Number(doc.id))),
        full: own.length >= MAX_BRANCHES_PER_BRAND,
      }
    }),
  }
}

/**
 * "It's a different business": a brand of its own, named after the listing
 * though a similar one exists. The listing is not saved here; the panel sets
 * its Brand and staff publish.
 */
export async function createSeparateBrand(
  req: PayloadRequest,
  listingId: unknown,
): Promise<
  | { ok: true; brand: { id: number; name: string } }
  | { ok: false; status: 400 | 403 | 404; message: string }
> {
  if (!isStaffUser(req.user)) return { ok: false, status: 403, message: 'Staff only.' }
  const listing = await readListing(req, listingId)
  if (!listing) return { ok: false, status: 404, message: 'That listing no longer exists.' }
  const name = await undecidedName(req, listing)
  if (name === null) {
    return {
      ok: false,
      status: 400,
      message: 'This listing already has its brand. Reload the page.',
    }
  }
  const base = slugBase(name, 'brand')
  const slug = await freeSlug(req as never, 'brands', [base, `${base}-2`, `${base}-3`])
  const brand = await req.payload.create({
    collection: 'brands',
    data: { name, slug } as never,
    locale: DEFAULT_LOCALE,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return { ok: true, brand: { id: Number(brand.id), name } }
}
