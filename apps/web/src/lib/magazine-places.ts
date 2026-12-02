import type { Payload, PayloadRequest } from 'payload'
import { PAGE_LAYOUT_LABELS, isPageLayout } from '@vardenia/core'

/**
 * Reading and changing the magazine places of a business (1 December 2026,
 * collections/MagazinePlaces). One form reserves one or more places; each is a
 * row of `magazine-places`, and the business keeps the one payment for all of
 * them.
 *
 * Listings made before this (and staff-made ones) may still hold a number in
 * the business's own `issue` / `listingNumber` fields. Every question "which
 * numbers are taken" asks both (collections/ListingRanges heldNumbers), and
 * `placesOf` reads such a listing as one place, so the admin, the emails and
 * the viewer show both the same way.
 *
 * Every read here is staff-only data, hence overrideAccess.
 */

export interface PlaceRow {
  /** The magazine-places row id; null for a listing's own number (legacy). */
  id: number | null
  issue: number | null
  governorate: string | null
  city: string | null
  listingNumber: number | null
  releasedNumber: number | null
  pageLayout: string | null
  page: string | null
  price: number | null
  downpaymentAmount: number | null
  position: number
  description: string | null
  photo: unknown
}

const idOf = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' && Number.isInteger(id) ? id : null
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

/** A magazine-places row as the helpers here read it. */
export function toPlaceRow(raw: Record<string, unknown>): PlaceRow {
  return {
    id: idOf(raw.id),
    issue: idOf(raw.issue),
    governorate: str(raw.governorate),
    city: str(raw.city),
    listingNumber: num(raw.listingNumber),
    releasedNumber: num(raw.releasedNumber),
    pageLayout: str(raw.pageLayout),
    page: str(raw.page),
    price: num(raw.price),
    downpaymentAmount: num(raw.downpaymentAmount),
    position: num(raw.position) ?? 1,
    description: str(raw.description),
    photo: raw.photo ?? null,
  }
}

/**
 * A listing that holds its number in its own fields (made before places, or by
 * staff) as one place, so it reads like any other. Null when it holds none.
 */
export function legacyPlace(business: Record<string, unknown>): PlaceRow | null {
  const issue = idOf(business.issue)
  const number = num(business.listingNumber)
  const lapsed = num(
    (business.submission as { payment?: { lapsedListingNumber?: unknown } } | null | undefined)
      ?.payment?.lapsedListingNumber,
  )
  if (issue === null || (number === null && lapsed === null)) return null
  const terms = (business.submission as { terms?: { page?: unknown } } | null | undefined)?.terms
  return {
    id: null,
    issue,
    governorate: str(business.governorate),
    city: str(business.city),
    listingNumber: number,
    releasedNumber: lapsed,
    pageLayout: str(business.pageLayout),
    page: str(terms?.page),
    price: null,
    downpaymentAmount: null,
    position: 1,
    description: null,
    photo: null,
  }
}

/** The magazine-places rows of one business, in the order of the form. */
export async function findPlaces(
  payload: Payload,
  businessId: number | string,
  req?: PayloadRequest,
): Promise<PlaceRow[]> {
  const found = await payload.find({
    collection: 'magazine-places',
    where: { business: { equals: businessId } },
    sort: 'position',
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    ...(req ? { req } : {}),
  } as never)
  return (found.docs as unknown as Record<string, unknown>[]).map(toPlaceRow)
}

/**
 * Every place of a business: its magazine-places rows, or, for a listing made
 * before them, its own number as one place.
 */
export async function placesOf(
  payload: Payload,
  business: Record<string, unknown> & { id: number | string },
  req?: PayloadRequest,
): Promise<PlaceRow[]> {
  const rows = await findPlaces(payload, business.id, req)
  if (rows.length > 0) return rows
  const legacy = legacyPlace(business)
  return legacy ? [legacy] : []
}

/**
 * The numbers magazine places hold in one block of an issue: its governorate,
 * and its city when the block has one. Given-back places hold none.
 */
export async function heldPlaceNumbers(
  payload: Payload,
  issueId: number | string,
  place: { governorate: string; city?: string | null },
  req?: PayloadRequest,
): Promise<number[]> {
  const city = typeof place.city === 'string' && place.city ? place.city : null
  const found = await payload.find({
    collection: 'magazine-places',
    where: {
      and: [
        { issue: { equals: issueId } },
        { governorate: { equals: place.governorate } },
        ...(city ? [{ city: { equals: city } }] : []),
        { listingNumber: { exists: true } },
      ],
    },
    select: { listingNumber: true },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    ...(req ? { req } : {}),
  } as never)
  return (found.docs as unknown as { listingNumber?: unknown }[])
    .map((d) => num(d.listingNumber))
    .filter((n): n is number => n !== null)
}

/**
 * Whether a number of an issue is held by anyone but `exceptBusiness`: a
 * listing's own number or a magazine place. Trashed listings are not found
 * (and have given their number back).
 */
export async function numberHeldByOther(
  payload: Payload,
  args: { issue: number | string; number: number; exceptBusiness: number | string },
  req?: PayloadRequest,
): Promise<boolean> {
  const [listings, places] = await Promise.all([
    payload.count({
      collection: 'businesses',
      where: {
        and: [
          { issue: { equals: args.issue } },
          { listingNumber: { equals: args.number } },
          { id: { not_equals: args.exceptBusiness } },
        ],
      },
      overrideAccess: true,
      ...(req ? { req } : {}),
    }),
    payload.count({
      collection: 'magazine-places',
      where: {
        and: [
          { issue: { equals: args.issue } },
          { listingNumber: { equals: args.number } },
          { business: { not_equals: args.exceptBusiness } },
        ],
      },
      overrideAccess: true,
      ...(req ? { req } : {}),
    } as never),
  ])
  return listings.totalDocs > 0 || places.totalDocs > 0
}

/**
 * Gives back the numbers of every place of a business that still holds one,
 * remembering each in `releasedNumber` (a lapsed form re-opened gets them back).
 */
export async function releasePlaces(
  payload: Payload,
  businessId: number | string,
  req?: PayloadRequest,
): Promise<number> {
  const rows = (await findPlaces(payload, businessId, req)).filter(
    (row) => row.id !== null && row.listingNumber !== null,
  )
  for (const row of rows) {
    await payload.update({
      collection: 'magazine-places',
      id: row.id as number,
      data: { listingNumber: null, releasedNumber: row.listingNumber },
      depth: 0,
      overrideAccess: true,
      ...(req ? { req } : {}),
    } as never)
  }
  return rows.length
}

/**
 * The given-back numbers of a business's places that someone else holds now,
 * as "issue:number" texts; empty when every one is free to give back.
 */
export async function takenReleasedNumbers(
  payload: Payload,
  businessId: number | string,
  req?: PayloadRequest,
): Promise<number[]> {
  const rows = await findPlaces(payload, businessId, req)
  const taken: number[] = []
  for (const row of rows) {
    if (row.listingNumber !== null || row.releasedNumber === null || row.issue === null) continue
    const held = await numberHeldByOther(
      payload,
      { issue: row.issue, number: row.releasedNumber, exceptBusiness: businessId },
      req,
    )
    if (held) taken.push(row.releasedNumber)
  }
  return taken
}

/** Gives each place its given-back number again (a lapsed form re-opened). */
export async function restorePlaces(
  payload: Payload,
  businessId: number | string,
  req?: PayloadRequest,
): Promise<number> {
  const rows = (await findPlaces(payload, businessId, req)).filter(
    (row) => row.id !== null && row.listingNumber === null && row.releasedNumber !== null,
  )
  for (const row of rows) {
    await payload.update({
      collection: 'magazine-places',
      id: row.id as number,
      data: { listingNumber: row.releasedNumber, releasedNumber: null },
      depth: 0,
      overrideAccess: true,
      ...(req ? { req } : {}),
    } as never)
  }
  return rows.length
}

/** "Half page · Page 62, position 3 · No. 12", the place as staff and owners read it. */
export function placeWords(row: PlaceRow, issueTitle?: string | null): string {
  const layout = isPageLayout(row.pageLayout) ? PAGE_LAYOUT_LABELS[row.pageLayout] : null
  const number = row.listingNumber ?? row.releasedNumber
  return [
    issueTitle || null,
    layout,
    row.page,
    number !== null ? `No. ${number}${row.listingNumber === null ? ' (given back)' : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The issue titles of some places, read once. */
export async function issueTitles(
  payload: Payload,
  rows: readonly PlaceRow[],
  req?: PayloadRequest,
): Promise<Map<number, string>> {
  const ids = [...new Set(rows.map((r) => r.issue).filter((id): id is number => id !== null))]
  if (ids.length === 0) return new Map()
  const found = await payload.find({
    collection: 'issues',
    where: { id: { in: ids } },
    select: { title: true },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    ...(req ? { req } : {}),
  } as never)
  return new Map(
    (found.docs as unknown as { id: number; title?: unknown }[]).map((d) => [
      d.id,
      typeof d.title === 'string' ? d.title : `Issue ${d.id}`,
    ]),
  )
}
