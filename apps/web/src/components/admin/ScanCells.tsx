import Link from 'next/link'
import { cache } from 'react'
import type { DefaultServerCellComponentProps, Payload } from 'payload'

/**
 * The Listing column of QR scans (16 December 2026).
 *
 * A code that is not a listing's, such as the one on a cover that opens the
 * home page, has no listing, and Payload's own cell printed "<No Listing>" for
 * its scans, which read like a fault. Now such a row says where the code
 * opens, in grey: "Home page", "Magazine places page"... A listing's scan shows
 * the listing's name, as before.
 *
 * As the list's first column it is also the link to the scan, which Payload's
 * default cell gave and a custom cell has to give itself (see ReferenceCell in
 * SubmissionCells).
 */

type Props = DefaultServerCellComponentProps

/** Where a code that is not a listing's opens, as the team says it. */
export const SCAN_TARGET_LABELS: Record<string, string> = {
  home: 'Home page',
  'magazine-places': 'Magazine places page',
  article: 'Magazine article',
  issue: 'Magazine issue',
  category: 'Category page',
  external: 'Another website',
  business: 'A listing',
}

const muted = { color: 'var(--theme-elevation-500)' } as const

/** Each code's target, once per render. Codes are few (one per listing at most, plus a handful). */
const targetsByCode = cache(async (payload: Payload): Promise<Map<string, string>> => {
  const result = await payload.find({
    collection: 'qr-codes',
    select: { targetType: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  return new Map(
    result.docs.map((doc) => [
      String(doc.id),
      String((doc as { targetType?: unknown }).targetType ?? ''),
    ]),
  )
})

/** One listing's name, once per render. */
const listingName = cache(async (payload: Payload, id: string): Promise<string | null> => {
  const doc = await payload
    .findByID({
      collection: 'businesses',
      id,
      select: { name: true },
      depth: 0,
      overrideAccess: true,
      trash: true,
    })
    .catch(() => null)
  const name = (doc as { name?: unknown } | null)?.name
  return typeof name === 'string' && name ? name : null
})

const idOf = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  return String(value)
}

/** What the Listing column says for one scan. */
export function scanListingText(args: {
  listingName: string | null
  hasListing: boolean
  target: string | undefined
}): { text: string; muted: boolean } {
  if (args.hasListing)
    return { text: args.listingName ?? 'Deleted listing', muted: !args.listingName }
  const label = args.target ? SCAN_TARGET_LABELS[args.target] : undefined
  return { text: label ?? 'Code no longer exists', muted: true }
}

export async function ScanListingCell(props: Props) {
  const data = (props.rowData ?? {}) as {
    id?: number | string
    business?: unknown
    qrCode?: unknown
  }
  const businessId = idOf(data.business)
  const populated =
    data.business && typeof data.business === 'object'
      ? ((data.business as { name?: unknown }).name as string | undefined)
      : undefined
  const qrId = idOf(data.qrCode)

  const shown = scanListingText({
    hasListing: businessId !== null,
    listingName:
      businessId === null
        ? null
        : typeof populated === 'string' && populated
          ? populated
          : await listingName(props.payload, businessId),
    target: qrId ? (await targetsByCode(props.payload)).get(qrId) : undefined,
  })
  const text = <span style={shown.muted ? muted : undefined}>{shown.text}</span>

  if (!props.link || data.id === undefined || data.id === null) return text
  const href =
    props.linkURL ??
    `${props.payload.config.routes.admin}/collections/${props.collectionSlug}/${encodeURIComponent(
      String(data.id),
    )}`
  return <Link href={href}>{text}</Link>
}
