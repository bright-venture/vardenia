import type { Payload, Where } from 'payload'
import type { Locale } from '@vardenia/i18n'
import { townLabel, websiteRegionLabel } from './labels'

/**
 * One card per restaurant brand in the directory (brands and branches PRD,
 * step 3, 11 December 2026). A brand with two or more published branches that
 * match the filters shows once, as its best-ranked matching branch, with the
 * brand's name and its branch count; the other branches are left out of the
 * query itself, so pagination and the result count stay honest. A town filter
 * keeps the branch in that town as the card ("Branch in Jounieh").
 *
 * Every read is public (`overrideAccess: false`), like the listing query it
 * narrows.
 */

export interface BrandCard {
  name: string
  slug: string
  /** Published branches of the brand, all towns. */
  branches: number
  /** The towns they are in, in the page's language, each once. */
  towns: string[]
}

type Ref = { id?: unknown; name?: unknown; slug?: unknown } | number | string | null | undefined

const brandIdOf = (value: Ref): string | null => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') return value.id === undefined ? null : String(value.id)
  return String(value)
}

/** The ids to leave out: every matching branch of a brand but its first. */
export async function hiddenBranchIds(
  payload: Payload,
  where: Where,
  sort: string[],
): Promise<string[]> {
  const found = await payload.find({
    collection: 'businesses',
    where: { and: [where, { brand: { exists: true } }] },
    select: { brand: true },
    sort,
    pagination: false,
    limit: 2000,
    depth: 0,
    overrideAccess: false,
  })
  const seen = new Set<string>()
  const hidden: string[] = []
  for (const doc of found.docs as { id: unknown; brand?: Ref }[]) {
    const brand = brandIdOf(doc.brand)
    if (brand === null) continue
    if (seen.has(brand)) hidden.push(String(doc.id))
    else seen.add(brand)
  }
  return hidden
}

/** `where` without the hidden ids. */
export const withoutIds = (where: Where, ids: readonly string[]): Where =>
  ids.length === 0 ? where : { and: [where, { id: { not_in: [...ids] } }] }

/** The brand card data for the brands on this page, by brand id (2+ branches only). */
export async function brandCards(
  payload: Payload,
  docs: readonly { brand?: unknown }[],
  locale: Locale,
): Promise<Map<string, BrandCard>> {
  const refs = new Map<string, { name: string; slug: string }>()
  for (const doc of docs) {
    const ref = doc.brand as Ref
    const id = brandIdOf(ref)
    if (id === null || typeof ref !== 'object' || ref === null) continue
    if (typeof ref.slug !== 'string' || !ref.slug) continue
    refs.set(id, { name: String(ref.name ?? ''), slug: ref.slug })
  }
  const out = new Map<string, BrandCard>()
  if (refs.size === 0) return out
  const members = await payload.find({
    collection: 'businesses',
    where: { brand: { in: [...refs.keys()] } },
    select: { brand: true, region: true, town: true, townAr: true },
    pagination: false,
    limit: 2000,
    depth: 0,
    overrideAccess: false,
  })
  const towns = new Map<string, Set<string>>()
  const counts = new Map<string, number>()
  for (const doc of members.docs as {
    brand?: Ref
    region?: unknown
    town?: unknown
    townAr?: unknown
  }[]) {
    const id = brandIdOf(doc.brand)
    if (id === null) continue
    counts.set(id, (counts.get(id) ?? 0) + 1)
    const town =
      townLabel(
        {
          town: typeof doc.town === 'string' ? doc.town : null,
          townAr: typeof doc.townAr === 'string' ? doc.townAr : null,
        },
        locale,
      ) || websiteRegionLabel(typeof doc.region === 'string' ? doc.region : null, locale)
    if (town) towns.set(id, (towns.get(id) ?? new Set()).add(town))
  }
  for (const [id, ref] of refs) {
    const branches = counts.get(id) ?? 0
    if (branches < 2) continue
    out.set(id, { ...ref, branches, towns: [...(towns.get(id) ?? [])] })
  }
  return out
}

/** Each doc with its brand card, when its brand has 2+ published branches. */
export async function withBrandCards<D extends { brand?: unknown }>(
  payload: Payload,
  docs: D[],
  locale: Locale,
): Promise<(D & { brandCard?: BrandCard })[]> {
  const cards = await brandCards(payload, docs, locale)
  if (cards.size === 0) return docs
  return docs.map((doc) => {
    const id = brandIdOf(doc.brand as Ref)
    const card = id === null ? undefined : cards.get(id)
    return card ? { ...doc, brandCard: card } : doc
  })
}
