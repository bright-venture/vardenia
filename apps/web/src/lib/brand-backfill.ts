import type { PayloadRequest } from 'payload'
import { brandKindOf, canHaveBrand } from '@vardenia/core'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { brandNameFor } from './branch-kind'
import { capName, freeSlug, slugBase } from './branches'
import { cityLabel, governorateLabel, websiteRegionLabel } from './labels'
import { similarBrands } from '../hooks/brandBranchOnPublish'

/**
 * Give every published place a brand, once (11 December 2026: every place is
 * the first branch of its own brand from its first publish; places published
 * before that have none). Run by src/maintenance/backfill-place-brands.ts,
 * with the user's go-ahead, on each database.
 *
 *  - A main place (no `branchOf`) with no brand gets one named after it,
 *    without a trailing town, unless a brand with a similar name holding the
 *    same kind exists: then it is listed for the team to decide, untouched.
 *  - A branch with no brand then joins its source's brand, if it has one.
 *
 * Nothing a visitor sees changes: a brand with one live branch has no page
 * and no directory card. `apply: false` only reports.
 */

export interface BackfillReport {
  created: { listingId: number; listing: string; brand: string }[]
  joined: { listingId: number; listing: string; brandId: number }[]
  /** Left for the team: a similar brand exists. */
  similar: { listingId: number; listing: string; brands: string[] }[]
}

const CONTEXT = { skipQrGeneration: true, skipAutoTranslate: true }

const idOf = (value: unknown): number | null => {
  const raw = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  const n = Number(raw)
  return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n) ? n : null
}

interface Row {
  id: number
  name?: unknown
  brand?: unknown
  branchOf?: unknown
  category?: unknown
  subcategories?: string[] | null
  city?: unknown
  governorate?: unknown
  town?: unknown
  region?: unknown
}

export async function backfillPlaceBrands(
  req: PayloadRequest,
  { apply }: { apply: boolean },
): Promise<BackfillReport> {
  const report: BackfillReport = { created: [], joined: [], similar: [] }
  const found = await req.payload.find({
    collection: 'businesses',
    where: { and: [{ _status: { equals: 'published' } }, { brand: { exists: false } }] },
    select: {
      name: true,
      brand: true,
      branchOf: true,
      category: true,
      subcategories: true,
      city: true,
      governorate: true,
      town: true,
      region: true,
    },
    pagination: false,
    limit: 10000,
    depth: 0,
    locale: DEFAULT_LOCALE,
    overrideAccess: true,
    req,
  })
  const rows = (found.docs as unknown as Row[]).filter((row) =>
    canHaveBrand(row.subcategories ?? []),
  )
  const brandOf = new Map<number, number>()

  for (const row of rows.filter((r) => idOf(r.branchOf) === null)) {
    const listing = String(row.name ?? '').trim()
    const name = capName(
      // The website town and region first, then the magazine's.
      brandNameFor(
        listing,
        [
          typeof row.town === 'string' ? row.town : '',
          websiteRegionLabel(typeof row.region === 'string' ? row.region : null, 'en'),
          cityLabel(typeof row.city === 'string' ? row.city : null, 'en'),
          governorateLabel(typeof row.governorate === 'string' ? row.governorate : null, 'en'),
        ].filter(Boolean),
      ),
    )
    if (!name) continue
    const similar = await similarBrands(req, name, brandKindOf(row.category))
    if (similar.length > 0) {
      report.similar.push({ listingId: row.id, listing, brands: similar.map((b) => b.name) })
      continue
    }
    report.created.push({ listingId: row.id, listing, brand: name })
    if (!apply) continue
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
    await req.payload.update({
      collection: 'businesses',
      id: row.id,
      data: { brand: brand.id } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      context: CONTEXT,
      req,
    })
    brandOf.set(row.id, Number(brand.id))
  }

  for (const row of rows.filter((r) => idOf(r.branchOf) !== null)) {
    const sourceId = idOf(row.branchOf)!
    let brandId = brandOf.get(sourceId) ?? null
    if (brandId === null) {
      const source = (await req.payload
        .findByID({
          collection: 'businesses',
          id: sourceId,
          depth: 0,
          select: { brand: true },
          overrideAccess: true,
          req,
        })
        .catch(() => null)) as { brand?: unknown } | null
      brandId = idOf(source?.brand)
    }
    if (brandId === null) continue
    report.joined.push({ listingId: row.id, listing: String(row.name ?? ''), brandId })
    if (!apply) continue
    await req.payload.update({
      collection: 'businesses',
      id: row.id,
      data: { brand: brandId } as never,
      locale: DEFAULT_LOCALE,
      depth: 0,
      overrideAccess: true,
      context: CONTEXT,
      req,
    })
  }
  return report
}
