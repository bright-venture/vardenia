import { GOVERNORATES } from '@vardenia/core/regions'
import type { ListingSummary } from './listings'
import { resolvePhotograph, type MediaField } from './media'
import { isReviewListing } from './review-listing'
import { isAllLebanon } from './issue-presentation'

/**
 * How many places each region of an issue shows before "Show all" (24 December
 * 2026). All Lebanon sent 408 cards at once: 2.8 MB of page, 174 phone screens.
 * Six fills whole rows at one, two and three columns, so the rest continues
 * the same grid without a gap.
 */
export const ISSUE_PLACES_FIRST = 6

/** The closing group, for places with no magazine region. */
export const OTHER_REGION = 'other'

export interface IssueRegion {
  slug: string
  listings: ListingSummary[]
}

/** The magazine's regions in its own order, each with its places. */
export function issueRegions(slug: string, all: ListingSummary[]): IssueRegion[] {
  const listings = isAllLebanon(slug) ? all.filter((l) => !isReviewListing(l)) : all
  const known = new Set<string>(GOVERNORATES.map((g) => g.slug))
  return [
    ...GOVERNORATES.map((g) => ({
      slug: g.slug as string,
      listings: listings.filter((l) => l.governorate === g.slug),
    })),
    {
      slug: OTHER_REGION,
      listings: listings.filter((l) => !l.governorate || !known.has(l.governorate)),
    },
  ].filter((region) => region.listings.length > 0)
}

/** Only what a card draws: this is sent to the browser as JSON. */
export function placeCard(listing: ListingSummary) {
  const photo = resolvePhotograph(listing.heroImage as MediaField, 'portrait')
  return {
    id: listing.id,
    slug: listing.slug,
    name: listing.name,
    tagline: listing.tagline,
    category: listing.category,
    subcategories: listing.subcategories,
    region: listing.region,
    town: listing.town,
    townAr: listing.townAr,
    openingHours: listing.openingHours,
    heroImage: photo
      ? { url: photo.src, alt: photo.alt, width: photo.width, height: photo.height }
      : null,
  }
}
