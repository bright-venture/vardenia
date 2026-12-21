import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'
import { getTranslations } from 'next-intl/server'
import { dataLocale, type Locale } from '@vardenia/i18n'
import config from '../payload.config'
import { findEvery } from './find-every'
import { publicFields } from './directory-public'
import { directoryDemos } from './review-listing'
import { townLabel, websiteRegionLabel } from './labels'
import type { SearchRow } from './instant-search'

export type { SearchRow }

/**
 * The instant search index (21 December 2026).
 *
 * Every published listing as one small row, per language, sent to the browser
 * once and searched there on every keystroke (components/InstantSearch), with
 * the same matching as the server search (lib/search-text). About 1,300 rows:
 * tens of kilobytes compressed, smaller than one photo, and no server call per
 * letter typed.
 *
 * A restaurant brand with two or more published branches is one result, as on
 * Eat & Drink: each branch keeps its own name to match on ("Burger King
 * Baalbek"), but shows as the brand and opens the brand page. `g` groups them.
 *
 * Only public fields: the read runs without overrideAccess, so drafts and
 * staff-only fields never reach it.
 */

interface Row {
  id: number
  name?: string | null
  tagline?: string | null
  slug?: string | null
  town?: string | null
  townAr?: string | null
  region?: string | null
  brand?: { id?: number; name?: string | null; slug?: string | null } | number | null
}

export async function buildSearchIndex(locale: Locale): Promise<SearchRow[]> {
  const payload = await getPayload({ config })
  const found = await findEvery<Row>(payload, {
    collection: 'businesses',
    where: { slug: { not_in: directoryDemos } },
    locale: dataLocale(locale),
    depth: 1,
    // The order the directory uses, so equal matches rank the same way.
    sort: ['-tier', 'name'],
    overrideAccess: false,
    select: {
      name: true,
      tagline: true,
      slug: true,
      town: true,
      townAr: true,
      region: true,
      brand: true,
    },
    populate: { brands: { name: true, slug: true } },
  })
  const rows = found.docs.map((doc) => publicFields(doc, locale))

  const branches = new Map<number, number>()
  for (const row of rows) {
    const brand = typeof row.brand === 'object' && row.brand ? row.brand : null
    if (brand?.id) branches.set(brand.id, (branches.get(brand.id) ?? 0) + 1)
  }
  const t = await getTranslations({ locale, namespace: 'brandPage' })

  const out: SearchRow[] = []
  for (const row of rows) {
    if (!row.slug || !row.name) continue
    const place = townLabel(row, locale) || websiteRegionLabel(row.region, locale)
    const brand = typeof row.brand === 'object' && row.brand ? row.brand : null
    const count = brand?.id ? (branches.get(brand.id) ?? 0) : 0
    const entry: SearchRow = { n: row.name, h: `/directory/${row.slug}` }
    if (row.tagline) entry.t = row.tagline
    if (brand?.id && brand.slug && count >= 2) {
      entry.d = brand.name || row.name
      entry.h = `/brands/${brand.slug}`
      entry.g = String(brand.id)
      entry.p = t('allBranches', { count })
    } else if (place) {
      entry.p = place
    }
    out.push(entry)
  }
  return out
}

/** The index for one language, cached until a listing changes (tag `businesses`). */
export const searchIndex = (locale: Locale) =>
  unstable_cache(() => buildSearchIndex(locale), ['search-index-v1', locale], {
    revalidate: 60 * 60,
    tags: ['businesses'],
  })()
