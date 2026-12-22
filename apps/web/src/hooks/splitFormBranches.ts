import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { capName, freeSlug, slugBase } from '../lib/branches'
import { cityLabel, governorateLabel } from '../lib/labels'
import { advisoryLock, partnerLockKey } from '../lib/partner-lock'

/**
 * Magazine places as branches (11 December 2026).
 *
 * One magazine form makes one brand. Each place it reserved after the first
 * is either another branch of that brand (`newBranch`), the same place as an
 * earlier place of the form (`samePlaceAs`, its position), or, with neither,
 * the business itself. Until the first publish every place belongs to the
 * form's one listing, so paying, lapsing, re-opening and rejecting work on the
 * whole form as before.
 *
 * On the first publish (everything paid), each branch becomes a listing of
 * its own: a copy of the business's content, named "<brand> <town>", with the
 * place's town and address, in the same brand, owned by the same partner.
 * Its places move to it, so its own QR code is the one printed on its pages.
 * These branches are paid through the magazine, so they never use the
 * owner's free branches (they have no `branchOf`, see lib/branch-allowance).
 */

interface PlaceRaw {
  id: number
  position: number
  governorate: string | null
  city: string | null
  newBranch: boolean
  samePlaceAs: number | null
  address: string | null
}

export interface BranchGroup {
  /** Positions of the places this branch prints, the first one first. */
  positions: number[]
  governorate: string | null
  city: string | null
  address: string | null
}

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const idOf = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' && Number.isInteger(id) ? id : null
}

/**
 * The new branches of one form's places, in order. Position 1 is the business
 * itself. A place marked as a new branch starts one; "same place as" follows
 * the earlier place to wherever it went (the business or its branch); a place
 * with neither, or pointing at a place that does not exist, stays with the
 * business.
 */
export function branchGroups(places: readonly PlaceRaw[]): BranchGroup[] {
  const sorted = [...places].sort((a, b) => a.position - b.position)
  const home = new Map<number, number | 'main'>()
  const groups = new Map<number, BranchGroup>()
  for (const place of sorted) {
    let key: number | 'main' = 'main'
    if (place.position > 1 && place.newBranch) key = place.position
    else if (place.position > 1 && place.samePlaceAs !== null) {
      key = home.get(place.samePlaceAs) ?? 'main'
    }
    home.set(place.position, key)
    if (key === 'main') continue
    const group = groups.get(key)
    if (group) {
      group.positions.push(place.position)
      group.address ??= place.address
    } else {
      groups.set(key, {
        positions: [place.position],
        governorate: place.governorate,
        city: place.city,
        address: place.address,
      })
    }
  }
  return [...groups.values()]
}

/** "Burger King Matn": the brand, then the branch's town. */
export function branchName(brand: string, group: Pick<BranchGroup, 'city' | 'governorate'>) {
  const town = cityLabel(group.city, 'en') || governorateLabel(group.governorate, 'en')
  return capName(town ? `${brand} ${town}` : brand)
}

/** The branches made in this save, for linkFormBranches (same request). */
const made = new WeakMap<PayloadRequest, Map<number, number[]>>()

const isFirstFormPublish = (doc: Record<string, unknown>, previousDoc: unknown) => {
  if ((previousDoc as { _status?: unknown } | undefined)?._status === 'published') return false
  if (doc._status !== 'published') return false
  const submission = (doc.submission ?? {}) as { plan?: unknown; ownerEmail?: unknown }
  return submission.plan === 'magazine' && typeof submission.ownerEmail === 'string'
}

/**
 * The published name of one of several places of a brand (11 December 2026):
 * "Burger King" becomes "Burger King Beirut", next to "Burger King Matn".
 * Either this magazine form made the other branches, or the brand already has
 * other listings (22 December 2026: a one-place form that joined an existing
 * brand kept the bare name). Only when its name is the brand's name exactly
 * (any other name is the owner's choice), and only on the first publish of a
 * listing sent through a form. Runs after brandBranchOnPublish, which chose
 * the brand. The web address (slug) stays as it was.
 */
export const nameFormMainPlace: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const merged = { ...(originalDoc ?? {}), ...(data ?? {}) } as Record<string, unknown>
  if (!originalDoc?.id || merged._status !== 'published') return data
  if (originalDoc._status === 'published') return data
  const submission = (merged.submission ?? {}) as { plan?: unknown }
  if (submission.plan !== 'magazine' && submission.plan !== 'website') return data
  const current = str(data?.name ?? originalDoc.name)
  const brandId = idOf(merged.brand)
  if (!current || brandId === null) return data
  const { payload } = req
  const brand = (await payload
    .findByID({
      collection: 'brands',
      id: brandId,
      depth: 0,
      locale: DEFAULT_LOCALE,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as { name?: unknown } | null
  const brandName = str(brand?.name)
  if (!brandName || current.toLowerCase() !== brandName.toLowerCase()) return data

  const found = await payload.find({
    collection: 'magazine-places',
    where: { business: { equals: originalDoc.id } },
    sort: 'position',
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
  } as never)
  const rows = found.docs as unknown as Record<string, unknown>[]
  const formMadeOthers = rows.some((row) => row.newBranch === true && (num(row.position) ?? 1) > 1)
  if (!formMadeOthers) {
    const others = await payload.count({
      collection: 'businesses',
      where: { and: [{ brand: { equals: brandId } }, { id: { not_equals: originalDoc.id } }] },
      overrideAccess: true,
      req,
    })
    if (others.totalDocs === 0) return data
  }
  // The magazine place it prints in, else the listing's own town.
  const first = rows.find((row) => (num(row.position) ?? 1) === 1)
  const town = first ? null : str(merged.town)
  const name = town
    ? capName(`${brandName} ${town}`)
    : branchName(brandName, {
        city: str((first ?? merged).city),
        governorate: str((first ?? merged).governorate),
      })
  return name === current ? data : { ...data, name }
}

/**
 * Makes the branches and moves their places. Runs before the QR codes are
 * told where they print (syncQrPrintedIssues), so the business's code is not
 * marked as printed on its branches' pages.
 */
export const splitFormBranches: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (!isFirstFormPublish(doc, previousDoc)) return doc
  // Nested saves merge their context into req.context, which is also this
  // save's own: a branch's QR link-back left skipQrGeneration set, and the
  // business itself then got no code (11 December 2026). Put it back as found.
  const saved = { ...req.context }
  try {
    return await makeFormBranches(doc, req)
  } finally {
    for (const key of Object.keys(req.context)) {
      if (!(key in saved)) delete req.context[key]
    }
    Object.assign(req.context, saved)
  }
}

async function makeFormBranches(
  doc: Parameters<CollectionAfterChangeHook>[0]['doc'],
  req: Parameters<CollectionAfterChangeHook>[0]['req'],
) {
  const { payload } = req

  const found = await payload.find({
    collection: 'magazine-places',
    where: { business: { equals: doc.id } },
    sort: 'position',
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
  } as never)
  const places: PlaceRaw[] = (found.docs as unknown as Record<string, unknown>[]).map((raw) => ({
    id: Number(raw.id),
    position: num(raw.position) ?? 1,
    governorate: str(raw.governorate),
    city: str(raw.city),
    newBranch: raw.newBranch === true,
    samePlaceAs: num(raw.samePlaceAs),
    address: str(raw.address),
  }))
  const groups = branchGroups(places)
  if (groups.length === 0) return doc

  // The business as stored in the default locale: the copy's source text.
  const source = (await payload.findByID({
    collection: 'businesses',
    id: doc.id,
    depth: 0,
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })) as unknown as Record<string, unknown>
  const brandId = idOf(doc.brand) ?? idOf(source.brand)
  let brand = str(source.name) ?? 'Branch'
  if (brandId !== null) {
    const row = (await payload
      .findByID({
        collection: 'brands',
        id: brandId,
        depth: 0,
        locale: DEFAULT_LOCALE,
        overrideAccess: true,
        req,
      })
      .catch(() => null)) as { name?: unknown } | null
    brand = str(row?.name) ?? brand
  }

  const ids: number[] = []
  for (const group of groups) {
    const name = branchName(brand, group)
    const base = slugBase(name, 'branch')
    const slug = await freeSlug(req as never, 'businesses', [base, `${base}-${group.positions[0]}`])
    const branch = await payload.create({
      collection: 'businesses',
      data: {
        name,
        slug,
        category: source.category,
        subcategories: source.subcategories,
        tier: source.tier,
        tagline: source.tagline ?? undefined,
        description: source.description ?? undefined,
        logo: idOf(source.logo) ?? undefined,
        heroImage: idOf(source.heroImage) ?? undefined,
        gallery: Array.isArray(source.gallery)
          ? source.gallery.map(idOf).filter((id) => id !== null)
          : [],
        contact: source.contact ?? undefined,
        payments: source.payments ?? undefined,
        governorate: group.governorate ?? source.governorate,
        city: group.city ?? undefined,
        address: group.address ?? undefined,
        contractStartsAt: source.contractStartsAt ?? undefined,
        contractEndsAt: source.contractEndsAt ?? undefined,
        booking: { enabled: false },
        // Paid on this form: staff see its reference, owner and payments.
        paidWith: doc.id,
        _status: 'draft',
      } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const branchId = Number(branch.id)
    for (const position of group.positions) {
      const place = places.find((p) => p.position === position)
      if (!place) continue
      await payload.update({
        collection: 'magazine-places',
        id: place.id,
        data: { business: branchId },
        depth: 0,
        overrideAccess: true,
        req,
      } as never)
    }
    // Published in the same save, in the business's brand: its own QR code is
    // minted and marked as printed in its places' issues.
    await payload.update({
      collection: 'businesses',
      id: branchId,
      data: { _status: 'published', ...(brandId !== null ? { brand: brandId } : {}) } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      req,
    })
    ids.push(branchId)
  }

  const byMain = made.get(req) ?? new Map<number, number[]>()
  byMain.set(Number(doc.id), ids)
  made.set(req, byMain)
  return doc
}

/**
 * Puts the branches in the owner's partner account, once linkPartnerOnPublish
 * has made or found it, under the same partner lock.
 */
export const linkFormBranches: CollectionAfterChangeHook = async ({ doc, req }) => {
  const ids = made.get(req)?.get(Number(doc.id))
  if (!ids || ids.length === 0) return doc
  made.get(req)?.delete(Number(doc.id))
  const email = String((doc.submission as { ownerEmail?: unknown }).ownerEmail ?? '')
    .trim()
    .toLowerCase()
  if (!email) return doc
  const { payload } = req
  const found = await payload.find({
    collection: 'business-users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const partner = found.docs[0] as { id: number | string } | undefined
  if (!partner) return doc
  await advisoryLock(req, partnerLockKey(partner.id))
  const fresh = (await payload.findByID({
    collection: 'business-users',
    id: partner.id,
    depth: 0,
    overrideAccess: true,
    req,
  })) as { businesses?: unknown[] }
  const current = (fresh.businesses ?? []).map(idOf).filter((id): id is number => id !== null)
  const next = [...current, ...ids.filter((id) => !current.includes(id))]
  if (next.length === current.length) return doc
  await payload.update({
    collection: 'business-users',
    id: partner.id,
    data: { businesses: next } as never,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}
