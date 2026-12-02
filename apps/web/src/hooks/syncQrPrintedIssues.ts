import type { CollectionAfterChangeHook } from 'payload'
import { findPlaces } from '../lib/magazine-places'

const idOf = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' && Number.isInteger(id) ? id : null
}

/**
 * The issues a published listing's QR code is printed in, from its magazine
 * places (1 December 2026). A listing has one code; with places in All
 * Lebanon and South, that one code is printed in both. The code's `issue` is
 * its first issue (the scan route reads it as one column) and `alsoPrintedIn`
 * the others, as staff set them by hand for the 2026 sample listings.
 *
 * Only ever adds: an issue already on the code stays, and one staff set is
 * never taken off (a printed code is permanent). Runs once the listing is
 * published and has its code (hooks/ensureQrCode runs first), in the same
 * transaction. Sample listings have no places, so their codes are untouched.
 */
export const syncQrPrintedIssues: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.skipQrGeneration || doc?._status !== 'published') return doc
  const codeId = idOf(doc.qrCode)
  if (codeId === null) return doc
  const places = await findPlaces(req.payload, doc.id, req)
  const issues = [
    ...new Set(
      places
        .filter((p) => p.listingNumber !== null)
        .map((p) => p.issue)
        .filter((id): id is number => id !== null),
    ),
  ]
  if (issues.length === 0) return doc

  const code = (await req.payload.findByID({
    collection: 'qr-codes',
    id: codeId,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })) as { issue?: unknown; alsoPrintedIn?: unknown } | null
  if (!code) return doc
  const first = idOf(code.issue)
  const also = Array.isArray(code.alsoPrintedIn)
    ? code.alsoPrintedIn.map(idOf).filter((id): id is number => id !== null)
    : []
  const issue = first ?? issues[0]!
  const nextAlso = [...also]
  for (const id of issues) if (id !== issue && !nextAlso.includes(id)) nextAlso.push(id)
  if (first === issue && nextAlso.length === also.length) return doc

  await req.payload.update({
    collection: 'qr-codes',
    id: codeId,
    data: { issue, alsoPrintedIn: nextAlso },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}
