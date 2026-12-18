import { getMessages } from '@vardenia/i18n/messages'
import { isLocale } from '@vardenia/i18n'
import { isReviewListing } from './review-listing'
import type { MediaField } from './media'

export const ALL_LEBANON_SLUG = 'all-lebanon-2026'
export const LEGACY_ALL_LEBANON_SLUG = 'all-lebanon'

export function isAllLebanon(slug?: string | null) {
  return slug === ALL_LEBANON_SLUG || slug === LEGACY_ALL_LEBANON_SLUG
}

export const ALL_LEBANON_DESCRIPTION =
  'Explore Lebanon through seven regional journeys in Vardenia’s All Lebanon travel magazine. Read all 200 pages online, from Beirut to the South.'

/** The import borrowed the Summer issue artwork. A genuine CMS cover always takes precedence. */
export function issueCover(
  issue: { slug?: string | null; cover?: unknown },
  locale: string,
): MediaField {
  const media = issue.cover as MediaField
  if (
    isAllLebanon(issue.slug) &&
    (!media || (typeof media === 'object' && /\/seed-issue-summer-2026[-.]/.test(media.url ?? '')))
  ) {
    return {
      url: '/journey/magazine-pages/all-lebanon-cover.webp',
      width: 1057,
      height: 1500,
      alt: getMessages(isLocale(locale) ? locale : 'en').magazine.coverAlt,
    }
  }
  return media
}

/** For readers, publication date determines the current edition. Keep catalogue order for ties. */
export function readerIssues<
  T extends { slug?: string | null; title?: string | null; publishedAt?: string | null },
>(issues: T[]) {
  const timestamp = (issue: T) => Date.parse(issue.publishedAt ?? '') || 0
  return issues
    .filter((issue) => !isReviewListing({ name: issue.title, slug: issue.slug }))
    .sort((a, b) => timestamp(b) - timestamp(a))
}
