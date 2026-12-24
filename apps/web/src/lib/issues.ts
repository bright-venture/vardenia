import { DIRECTORY_COPY_VERSION, publicFields } from './directory-public'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'
import { dataLocale, type Locale } from '@vardenia/i18n'
import config from '../payload.config'
import { isReviewListing } from './review-listing'
import { ALL_LEBANON_SLUG, LEGACY_ALL_LEBANON_SLUG } from './issue-presentation'
import type { ListingSummary } from './listings'
import { CARD_SELECT } from './listings'

/**
 * Read side for print editions.
 *
 * Issues have no draft state, unlike articles: an edition either exists or it
 * does not. So these queries are simpler than the editorial ones, but they still
 * run with `overrideAccess: false` so the rule stays uniform across every public
 * page. One exception is one too many to remember.
 */

export type Issue = NonNullable<Awaited<ReturnType<typeof findIssueBySlug>>>

const client = async () => getPayload({ config })

/**
 * What a public read of an issue never needs: its slots (one entry per
 * listing, up to a few hundred KB on a big magazine) and the template link.
 * Both are staff-only fields, so a public reader got neither, but the database
 * still fetched them before Payload dropped them. Excluding them here keeps
 * the archive and the issue page light however large an issue's template is.
 */
const PUBLIC_SELECT = { slots: false, template: false } as const

export async function findIssues(locale: Locale) {
  const payload = await client()
  return payload.find({
    collection: 'issues',
    locale: dataLocale(locale),
    depth: 1,
    // Newest edition first, which is what a reader wants; the archive runs down.
    sort: ['-issueNumber'],
    limit: 100,
    overrideAccess: false,
    select: PUBLIC_SELECT,
  })
}

/** Deduped per request: generateMetadata and the page body both load it. */
export const findIssueBySlug = cache(async (slug: string, locale: Locale) => {
  const payload = await client()
  const result = await payload.find({
    collection: 'issues',
    where: { slug: { equals: slug } },
    locale: dataLocale(locale),
    depth: 1,
    limit: 1,
    overrideAccess: false,
    select: PUBLIC_SELECT,
  })
  return result.docs[0] ?? null
})

// Link to the published edition. Older databases only have the original slug.
export async function findAllLebanonIssue() {
  return (
    (await findIssueBySlug(ALL_LEBANON_SLUG, 'en')) ??
    findIssueBySlug(LEGACY_ALL_LEBANON_SLUG, 'en')
  )
}

/** Slugs for static generation. Published only, because that is all this returns. */
export async function findAllIssueSlugs({
  indexableOnly = false,
}: { indexableOnly?: boolean } = {}) {
  const payload = await client()
  const result = await payload.find({
    collection: 'issues',
    limit: 500,
    depth: 0,
    pagination: false,
    overrideAccess: false,
    select: { slug: true, title: true },
  })
  const docs = indexableOnly
    ? result.docs.filter((doc) => !isReviewListing({ name: doc.title, slug: doc.slug }))
    : result.docs
  return docs.map((doc) => doc.slug).filter((slug): slug is string => Boolean(slug))
}

/**
 * Every article printed in one edition, in page order.
 *
 * Page order, not publication order: this is a table of contents for a physical
 * object, so it should read the way the magazine reads. Articles with no page
 * number fall to the end rather than being hidden.
 */
export async function findArticlesInIssue(issueId: number | string, locale: Locale) {
  const payload = await client()
  const result = await payload.find({
    collection: 'articles',
    where: { 'print.issue': { equals: issueId } },
    locale: dataLocale(locale),
    depth: 1,
    limit: 200,
    sort: ['print.pageFrom'],
    overrideAccess: false,
  })
  return result.docs
}

/**
 * Every listing printed in one edition, by name (11 November 2026).
 *
 * A listing is in an issue when its printed QR code is: the code's `issue` is
 * what the print sheet filters on and what marks a code as printed, so it is
 * the one record of which places the magazine carries. A code printed in more
 * than one issue (All Lebanon and its regional edition) lists the others in
 * `alsoPrintedIn` (30 November 2026), so it counts in each.
 *
 * The codes are read with `overrideAccess` because the QR collection is
 * staff-only (it holds redirect targets and scan counts); only the listing ids
 * leave that query, as in `printedCodes`. The listings themselves are read
 * under the public rule, so a listing taken back to draft drops off the page.
 *
 * Cached for a day, like the page (an hour here held the page to an hour). Three
 * tags clear it at once: `businesses` for a listing renamed or unpublished,
 * `qr-codes` for a code added or moved to another issue, and `media` for a
 * photo replaced.
 */
export async function findListingsInIssue(
  issueId: number,
  locale: Locale,
): Promise<ListingSummary[]> {
  const run = async (): Promise<ListingSummary[]> => {
    const payload = await client()
    const codes = await payload.find({
      collection: 'qr-codes',
      where: {
        and: [
          // Its first issue, or one of the others printing the same code.
          { or: [{ issue: { equals: issueId } }, { alsoPrintedIn: { in: [issueId] } }] },
          { targetType: { equals: 'business' } },
          { active: { equals: true } },
        ],
      },
      depth: 0,
      limit: 5000,
      pagination: false,
      overrideAccess: true,
      select: { business: true },
    })
    const ids = [
      ...new Set(
        codes.docs
          .map((doc) => (typeof doc.business === 'object' ? doc.business?.id : doc.business))
          .filter((id): id is number => typeof id === 'number'),
      ),
    ]
    if (ids.length === 0) return []

    const result = await payload.find({
      collection: 'businesses',
      where: { id: { in: ids } },
      locale: dataLocale(locale),
      depth: 1,
      limit: ids.length,
      pagination: false,
      // Drafts are excluded by the collection's own access rule.
      overrideAccess: false,
      sort: ['name'],
      // The card fields only (14 December 2026).
      select: CARD_SELECT,
      joins: false,
    })
    return result.docs.map((doc) => publicFields(doc, locale)) as ListingSummary[]
  }

  return unstable_cache(run, ['issue-listings', DIRECTORY_COPY_VERSION, String(issueId), locale], {
    revalidate: 60 * 60 * 24,
    tags: ['businesses', 'qr-codes', 'media'],
  })()
}
