import type { Payload, PayloadRequest } from 'payload'
import { MAX_BRANCHES_PER_BRAND, brandKindOf } from '@vardenia/core'
import { isStaffUser } from '../access'

/**
 * Merge one brand into another (brands and branches PRD, step 4,
 * 11 December 2026): for two franchisees who each started "Burger King".
 *
 * Every listing of `from` moves to `into`, `from`'s address (its slug and any
 * it had collected) is kept on `into` as a former slug so old links and QR
 * landing pages forward, and `from` is deleted. One transaction: all of it or
 * nothing. Staff only. The merged brand may hold at most the per-brand cap.
 */

export type MergeOutcome =
  | { ok: true; moved: number; into: { id: number; slug: string } }
  | { ok: false; status: 400 | 403 | 404 | 409 | 500; code: string; message: string }

const CONTEXT = { skipQrGeneration: true, skipAutoTranslate: true }

interface BrandRow {
  id: number
  slug?: unknown
  formerSlugs?: { slug?: unknown }[] | null
}

const slugsOf = (brand: BrandRow): string[] => [
  ...(typeof brand.slug === 'string' && brand.slug ? [brand.slug] : []),
  ...(brand.formerSlugs ?? []).flatMap((row) =>
    typeof row?.slug === 'string' && row.slug ? [row.slug] : [],
  ),
]

export async function mergeBrands(args: {
  payload: Payload
  user: unknown
  fromId: unknown
  intoId: unknown
}): Promise<MergeOutcome> {
  const { payload } = args
  if (!isStaffUser(args.user)) {
    return { ok: false, status: 403, code: 'forbidden', message: 'Staff only.' }
  }
  const fromId = Number(args.fromId)
  const intoId = Number(args.intoId)
  if (!Number.isInteger(fromId) || !Number.isInteger(intoId) || fromId <= 0 || intoId <= 0) {
    return { ok: false, status: 400, code: 'bad-input', message: 'Choose the two brands.' }
  }
  if (fromId === intoId) {
    return {
      ok: false,
      status: 400,
      code: 'same',
      message: 'Choose a different brand to merge into.',
    }
  }

  const transactionID = await payload.db.beginTransaction()
  const req = { payload, transactionID, user: args.user } as unknown as PayloadRequest
  try {
    const read = (id: number) =>
      payload
        .findByID({ collection: 'brands', id, depth: 0, overrideAccess: true, req })
        .catch(() => null) as Promise<BrandRow | null>
    const [from, into] = await Promise.all([read(fromId), read(intoId)])
    if (!from || !into) {
      if (transactionID) await payload.db.rollbackTransaction(transactionID)
      return { ok: false, status: 404, code: 'not-found', message: 'That brand no longer exists.' }
    }

    const [moving, staying] = await Promise.all(
      [fromId, intoId].map((id) =>
        payload.count({
          collection: 'businesses',
          where: { brand: { equals: id } },
          overrideAccess: true,
          req,
        }),
      ),
    )
    // One kind of place per brand: a hotel brand is not merged into a restaurant one.
    const kinds = await payload.find({
      collection: 'businesses',
      where: { brand: { in: [fromId, intoId] } },
      select: { category: true },
      pagination: false,
      limit: MAX_BRANCHES_PER_BRAND * 4,
      depth: 0,
      trash: true,
      overrideAccess: true,
      req,
    })
    const distinct = new Set(
      (kinds.docs as { category?: unknown }[])
        .map((doc) => brandKindOf(doc.category))
        .filter((kind) => kind !== null),
    )
    if (distinct.size > 1) {
      if (transactionID) await payload.db.rollbackTransaction(transactionID)
      return {
        ok: false,
        status: 409,
        code: 'other-kind',
        message: 'These brands hold different kinds of place; one brand holds one kind.',
      }
    }

    if (moving!.totalDocs + staying!.totalDocs > MAX_BRANCHES_PER_BRAND) {
      if (transactionID) await payload.db.rollbackTransaction(transactionID)
      return {
        ok: false,
        status: 409,
        code: 'too-many',
        message: `Together they would have ${moving!.totalDocs + staying!.totalDocs} listings; a brand holds at most ${MAX_BRANCHES_PER_BRAND}.`,
      }
    }

    // The listings, the trash included, so nothing points at a deleted brand.
    const listings = await payload.find({
      collection: 'businesses',
      where: { brand: { equals: fromId } },
      select: { slug: true },
      pagination: false,
      limit: MAX_BRANCHES_PER_BRAND * 2,
      depth: 0,
      trash: true,
      overrideAccess: true,
      req,
    })
    for (const doc of listings.docs) {
      await payload.update({
        collection: 'businesses',
        id: doc.id,
        data: { brand: intoId } as never,
        depth: 0,
        trash: true,
        overrideAccess: true,
        context: CONTEXT,
        req,
      })
    }

    const former = [...new Set([...slugsOf(into).slice(1), ...slugsOf(from)])].filter(
      (slug) => slug !== into.slug,
    )
    await payload.update({
      collection: 'brands',
      id: intoId,
      data: { formerSlugs: former.map((slug) => ({ slug })) } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
    await payload.delete({ collection: 'brands', id: fromId, overrideAccess: true, req })

    if (transactionID) await payload.db.commitTransaction(transactionID)
    return {
      ok: true,
      moved: listings.docs.length,
      into: { id: intoId, slug: String(into.slug ?? '') },
    }
  } catch (error) {
    if (transactionID) await payload.db.rollbackTransaction(transactionID)
    return {
      ok: false,
      status: 500,
      code: 'failed',
      message: error instanceof Error ? error.message : 'The merge failed; nothing was changed.',
    }
  }
}

/** The current slug of the public brand that used to be at `slug`, or null. */
export async function formerBrandSlug(payload: Payload, slug: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null
  const found = await payload.find({
    collection: 'brands',
    where: { 'formerSlugs.slug': { equals: slug } },
    select: { slug: true },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  const next = (found.docs[0] as { slug?: unknown } | undefined)?.slug
  return typeof next === 'string' && next && next !== slug ? next : null
}
