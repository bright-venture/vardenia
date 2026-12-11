import { getPayload } from 'payload'
import config from '../payload.config'
import { findEvery } from './find-every'

/**
 * Public brand access requires a published branch; the sitemap lists only
 * brands with two or more (with one, the brand page forwards to the place,
 * since every place has a brand from its first publish, 11 December 2026).
 */
export async function findPublicBrandSlugs(): Promise<string[]> {
  const payload = await getPayload({ config })
  const [result, listings] = await Promise.all([
    findEvery<{ id: number | string; slug?: string | null }>(payload, {
      collection: 'brands',
      overrideAccess: false,
      depth: 0,
      select: { slug: true },
    }),
    findEvery<{ brand?: unknown }>(payload, {
      collection: 'businesses',
      overrideAccess: false,
      depth: 0,
      where: { brand: { exists: true } },
      select: { brand: true },
    }),
  ])
  if (!result.complete || !listings.complete) {
    throw new Error('The brand sitemap exceeds its pagination limit.')
  }
  const counts = new Map<string, number>()
  for (const { brand } of listings.docs) {
    const id = typeof brand === 'object' && brand !== null ? (brand as { id?: unknown }).id : brand
    if (id !== null && id !== undefined) counts.set(String(id), (counts.get(String(id)) ?? 0) + 1)
  }
  return result.docs.flatMap(({ id, slug }) =>
    slug && (counts.get(String(id)) ?? 0) >= 2 ? [slug] : [],
  )
}
