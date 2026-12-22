import { APIError } from 'payload'
import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { MAX_BRANCHES_PER_BRAND, brandKindOf, canHaveBrand } from '@vardenia/core'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { brandNameFor, isBranchListing, isSimilarBrand } from '../lib/branch-kind'
import { cityLabel, governorateLabel, websiteRegionLabel } from '../lib/labels'
import { branchLiveEmail } from '../lib/branch-email'
import { capName, freeSlug, slugBase } from '../lib/branches'
import { siteOrigin } from '../lib/auth-email'
import { afterCommit } from '../lib/after-commit'
import { reportError } from '../lib/report'

/**
 * Every place belongs to a brand from its first publish (11 December 2026): a
 * place sent through a public form is the first branch of a new brand named
 * after it (without a trailing town), and the branches its owner adds join
 * that brand. A new brand only ever comes from a new place.
 *
 * The brand of a partner's branch is decided when the team publishes it
 * (brands and branches PRD, step 1, 11 December 2026), never when the owner
 * sends it, so a franchisee's first branch cannot make a second "Burger King".
 *
 * On the first publish of a listing that carries `branchOf`:
 *
 *  - Brand already set (by staff, or the source's when it was sent): kept.
 *  - Else the source's brand, if it has one.
 *  - Else a brand made from the source's name, unless a brand with a similar
 *    name exists (lib/branch-kind isSimilarBrand): then the publish stops and
 *    names it, so staff set Brand to it, or make and set another one.
 *
 * A source with no brand joins the branch's, so both show under one brand. A
 * source already in another brand is left alone (staff chose otherwise). The
 * brand's listing cap still applies.
 */

const CONTEXT = { skipQrGeneration: true, skipAutoTranslate: true }

const idOf = (value: unknown): number | null => {
  const raw = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  const n = Number(raw)
  return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n) ? n : null
}

const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/**
 * A listing's towns and regions, in English: the town a brand name drops.
 * The website's town and region first, then the magazine's, so "Burger King
 * Jal El Dib" and "Burger King Matn" both read as Burger King.
 */
const townsOf = (listing: {
  town?: unknown
  region?: unknown
  city?: unknown
  governorate?: unknown
}): string[] =>
  [
    textOf(listing.town) ?? '',
    websiteRegionLabel(textOf(listing.region), 'en'),
    cityLabel(textOf(listing.city), 'en'),
    governorateLabel(textOf(listing.governorate), 'en'),
  ].filter(Boolean)

const firstText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim()
  if (value && typeof value === 'object') {
    const map = value as Record<string, unknown>
    const own = map[DEFAULT_LOCALE]
    if (typeof own === 'string' && own.trim()) return own.trim()
    const any = Object.values(map).find((v) => typeof v === 'string' && v.trim())
    return typeof any === 'string' ? any.trim() : ''
  }
  return ''
}

/**
 * Brands whose name (in any language) looks like `name`. With `kind`, only
 * brands holding that kind of place (or none yet): a hotel "Bella" is not a
 * restaurant "Bella" (one kind per brand, hooks/guardBrandKind).
 */
export async function similarBrands(
  req: PayloadRequest,
  name: string,
  kind: string | null = null,
): Promise<{ id: number; name: string }[]> {
  const found = await req.payload.find({
    collection: 'brands',
    limit: 1000,
    pagination: false,
    depth: 0,
    locale: 'all',
    select: { name: true },
    overrideAccess: true,
    req,
  })
  const out: { id: number; name: string }[] = []
  for (const doc of found.docs as { id: number; name?: unknown }[]) {
    const names =
      doc.name && typeof doc.name === 'object'
        ? Object.values(doc.name as Record<string, unknown>).filter(
            (v): v is string => typeof v === 'string',
          )
        : typeof doc.name === 'string'
          ? [doc.name]
          : []
    if (names.some((brandName) => isSimilarBrand(brandName, name))) {
      out.push({ id: Number(doc.id), name: firstText(doc.name) })
    }
  }
  if (kind === null || out.length === 0) return out
  const others = await req.payload.find({
    collection: 'businesses',
    where: {
      and: [{ brand: { in: out.map((b) => b.id) } }, { category: { not_equals: kind } }],
    },
    select: { brand: true },
    pagination: false,
    limit: 1000,
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })
  const otherKind = new Set(
    (others.docs as { brand?: unknown }[])
      .map((doc) => idOf(doc.brand))
      .filter((id) => id !== null),
  )
  return out.filter((brand) => !otherKind.has(brand.id))
}

export interface BrandSource {
  id: number
  name?: unknown
  brand?: unknown
  city?: unknown
  governorate?: unknown
  town?: unknown
  region?: unknown
}

/** The place a partner's branch was added from (`branchOf`), or null. */
export async function brandSource(
  req: PayloadRequest,
  branchOf: unknown,
): Promise<BrandSource | null> {
  const id = idOf(branchOf)
  if (id === null) return null
  return (await req.payload
    .findByID({
      collection: 'businesses',
      id,
      depth: 0,
      locale: DEFAULT_LOCALE,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as BrandSource | null
}

/** The brand name a listing gets: its source's name or its own, without the town. */
export function ownBrandName(listing: Record<string, unknown>, source: BrandSource | null): string {
  const from = source ?? listing
  return capName(brandNameFor(firstText(from.name) || firstText(listing.name), townsOf(from)))
}

/**
 * Why a publish stopped on a similar brand, and what to do. The admin's error
 * toast splits a message at its first colon, then at every comma, into a
 * counted list ("already exists (3):" for one brand, 22 December 2026), so
 * the message holds no colon and no comma, brand names included.
 */
export function similarBrandMessage(names: readonly string[]): string {
  const quoted = names.map((name) => `"${name.replace(/[:,]+/g, ' ').replace(/\s+/g, ' ').trim()}"`)
  const [exists, them] =
    quoted.length === 1
      ? [`The brand ${quoted[0]} already exists.`, 'it']
      : [`These brands already exist and look the same. ${quoted.join(' and ')}.`, 'the right one']
  return `${exists} Use the Brand box under Submission to add this listing to ${them} or to give it a brand of its own. Then publish again.`
}

export const brandBranchOnPublish: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (data?._status !== 'published' || originalDoc?._status === 'published') return data
  const merged = { ...(originalDoc ?? {}), ...data }
  if (!canHaveBrand((merged.subcategories as string[] | undefined) ?? [])) return data
  const source = await brandSource(req, merged.branchOf)

  let brandId = idOf(merged.brand)
  if (brandId === null) brandId = idOf(source?.brand)
  if (brandId === null) {
    // A new place (no source) names its own brand; a branch whose source has
    // none names it after the source. Either way without a trailing town.
    const name = ownBrandName(merged, source)
    if (!name) {
      throw new APIError('Set Brand on the Classification tab before publishing.', 400, null, true)
    }
    const similar = await similarBrands(req, name, brandKindOf(merged.category))
    if (similar.length > 0) {
      throw new APIError(similarBrandMessage(similar.map((b) => b.name)), 400, null, true)
    }
    const base = slugBase(name, 'brand')
    const slug = await freeSlug(req, 'brands', [base, `${base}-2`, `${base}-3`])
    const brand = await req.payload.create({
      collection: 'brands',
      data: { name, slug } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      req,
    })
    brandId = Number(brand.id)
  }

  const members = await req.payload.count({
    collection: 'businesses',
    where: {
      and: [
        { brand: { equals: brandId } },
        ...(originalDoc?.id !== undefined ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    },
    overrideAccess: true,
    req,
  })
  if (members.totalDocs >= MAX_BRANCHES_PER_BRAND) {
    throw new APIError(
      `This brand already has ${MAX_BRANCHES_PER_BRAND} listings, the most one brand can hold.`,
      400,
      null,
      true,
    )
  }

  if (source && idOf(source.brand) === null) {
    await req.payload.update({
      collection: 'businesses',
      id: source.id,
      data: { brand: brandId } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      context: CONTEXT,
      req,
    })
  }
  return { ...data, brand: brandId }
}

const ARABIC = /[؀-ۿ]/

/** Emails the owner once their branch is live, after the publish commits. */
export const notifyBranchPublished: CollectionAfterChangeHook = ({ doc, previousDoc, req }) => {
  try {
    if (previousDoc?._status === 'published' || doc?._status !== 'published') return doc
    if (!isBranchListing(doc)) return doc
    const submission = (doc.submission ?? {}) as { ownerEmail?: unknown; ownerName?: unknown }
    const to = typeof submission.ownerEmail === 'string' ? submission.ownerEmail : ''
    if (!to) return doc
    const { payload } = req
    const id = Number(doc.id)
    afterCommit(req, async () => {
      try {
        const fresh = (await payload
          .findByID({ collection: 'businesses', id, depth: 1, overrideAccess: true })
          .catch(() => null)) as {
          _status?: unknown
          name?: unknown
          slug?: unknown
          brand?: { name?: unknown } | number | null
        } | null
        if (fresh?._status !== 'published') return
        const partnerName = String(submission.ownerName ?? '')
        const locale = ARABIC.test(partnerName) ? 'ar' : 'en'
        const brandName =
          fresh.brand && typeof fresh.brand === 'object' ? firstText(fresh.brand.name) : ''
        const email = branchLiveEmail({
          branchName: firstText(fresh.name),
          brandName: brandName || null,
          partnerName,
          locale,
          url: `${siteOrigin()}/${locale}/directory/${encodeURIComponent(String(fresh.slug ?? ''))}`,
        })
        await payload.sendEmail({ to, subject: email.subject, html: email.html })
      } catch (error) {
        await reportError(error, { source: 'branch.live-email', extra: { listingId: id } })
      }
    })
  } catch {
    // An email never stops a publish.
  }
  return doc
}
