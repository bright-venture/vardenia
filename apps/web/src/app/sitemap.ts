import { findPublicBrandSlugs } from '../lib/brand-slugs'
import type { MetadataRoute } from 'next'
import {
  EVENT_STAFF_COMING_SOON,
  EVENT_STAFF_ROLES,
  EVENT_STAFF_SECTION,
  SECTIONS,
  isComingSoonCategory,
} from '@vardenia/core'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { BEIRUT_GUIDE_PATH, BYBLOS_GUIDE_PATH } from '../components/journey/destinations'
import { alternatesFor } from '../lib/seo'
import { CONTENT_PAGE_SLUGS } from '../lib/pages'
import { hiddenPages, isHrefHidden } from '../lib/hidden-pages'
import { findAllListingSlugs } from '../lib/listings'
import { findAllArticleSlugs } from '../lib/articles'
import { findAllIssueSlugs } from '../lib/issues'
import { isIndexingAllowed } from '../lib/indexing'

/**
 * The list of pages we want indexed, handed to search engines directly.
 *
 * Crawlers find pages by following links, which is slow and misses anything not
 * linked prominently - a listing forty pages into the directory, say. A sitemap
 * removes the guesswork.
 *
 * Every entry declares both language versions through `alternates.languages`.
 * That matters more here than on a monolingual site: without it Google reads the
 * English and Arabic versions of a listing as two separate pages competing for
 * the same terms, and picks one more or less arbitrarily. With it, they are one
 * page in two languages, and the right one is served to each reader.
 *
 * Only published documents appear: every `findAll*Slugs` query runs with
 * `overrideAccess: false`, so drafts are filtered out in the database rather
 * than here. A sitemap is a public document and a leaked draft slug in one is
 * an invitation.
 */

/**
 * Rebuilt at most once an hour, in the background.
 *
 * Without this the sitemap was built once per deploy and never again - the
 * build output recorded it as `initialRevalidateSeconds: false` - so a listing
 * published today was absent from it until somebody next deployed, however
 * many printed codes already pointed at it. An hour matches the listing pages
 * themselves, and costs one pass over the slugs per hour, not per crawl.
 *
 * If a rebuild fails, Next serves the last sitemap that built and retries on a
 * later request - its documented behaviour for revalidation errors, relied on
 * here rather than tested. That covers findAllListingSlugs refusing at its
 * ceiling: at build time that fails the deploy, and at runtime the previous
 * sitemap stays up while the error is logged.
 */
export const revalidate = 3600

const CHANGE_FREQUENCY = {
  /** The directory grows and listings get edited. */
  listing: 'weekly',
  /** Editorial is written once and rarely revised. */
  article: 'monthly',
  /** An issue is fixed the moment it prints. */
  issue: 'yearly',
  /** Index pages change whenever anything under them does. */
  index: 'daily',
} as const

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  /*
   * Empty while the site asks not to be indexed. robots.txt already says so,
   * but the sitemap was still served in full, listing every listing's address
   * to anyone who asked before launch. It fills in on the deploy that sets
   * NEXT_PUBLIC_ALLOW_INDEX.
   */
  if (!isIndexingAllowed()) return []
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')

  const [listings, articles, issues, brands] = await Promise.all([
    findAllListingSlugs({ indexableOnly: true }),
    findAllArticleSlugs({ indexableOnly: true }),
    findAllIssueSlugs(),
    findPublicBrandSlugs(),
  ])

  const entries: MetadataRoute.Sitemap = []
  // Not the pages an admin has hidden (lib/hidden-pages): they answer "not
  // found". One check for every address, so a section, the magazine's pages or
  // the directory leave the sitemap the moment they are hidden.
  const hidden = await hiddenPages()

  const push = (
    path: string,
    changeFrequency: (typeof CHANGE_FREQUENCY)[keyof typeof CHANGE_FREQUENCY],
    priority: number,
  ) => {
    if (isHrefHidden(path, hidden)) return
    const alternates = alternatesFor(path, DEFAULT_LOCALE)
    entries.push({
      url: `${base}${path}`,
      // Omit lastModified until actual content revision dates are available.
      // Regeneration time is not evidence that every page changed.
      changeFrequency,
      priority,
      alternates: {
        languages: Object.fromEntries(
          Object.entries(alternates.languages ?? {}).map(([locale, p]) => [locale, `${base}${p}`]),
        ),
      },
    })
  }

  // Landing pages first. Priority is a hint about relative importance within
  // this site, not a ranking lever - Google largely ignores it, but it costs
  // nothing and other crawlers do read it.
  push('/', CHANGE_FREQUENCY.index, 1)
  entries.push({ url: `${base}${BYBLOS_GUIDE_PATH}`, changeFrequency: CHANGE_FREQUENCY.article })
  entries.push({ url: `${base}${BEIRUT_GUIDE_PATH}`, changeFrequency: CHANGE_FREQUENCY.article })
  push('/directory', CHANGE_FREQUENCY.index, 0.9)

  /**
   * The seven sections, generated rather than listed.
   *
   * These are the pages a search for "boutique hotels Lebanon" should find, so
   * leaving them out would have meant the most valuable landing pages on the
   * site being reachable only by following a link from the header. Built from
   * `SECTIONS` so an eighth category cannot appear in the navigation and quietly
   * miss the sitemap.
   *
   * Ranked with the directory rather than below it: a section is a better answer
   * to a real search than "every listing in Lebanon" is.
   */
  // Not the sections that are coming soon (core COMING_SOON_CATEGORIES): a
  // page with no listings yet is not worth offering to search engines.
  for (const section of SECTIONS) {
    if (!isComingSoonCategory(section.category)) {
      push(`/${section.path}`, CHANGE_FREQUENCY.index, 0.9)
    }
  }
  // Event Staff and its two request forms (18 November 2026).
  // Event Staff is coming soon (core EVENT_STAFF_COMING_SOON): its forms send
  // readers back to the section page, so none of it is listed until it opens.
  if (!EVENT_STAFF_COMING_SOON) {
    push(`/${EVENT_STAFF_SECTION.path}`, CHANGE_FREQUENCY.index, 0.7)
    for (const role of EVENT_STAFF_ROLES) {
      push(`/${EVENT_STAFF_SECTION.path}/${role.slug}`, CHANGE_FREQUENCY.index, 0.6)
    }
  }

  push('/magazine', CHANGE_FREQUENCY.index, 0.9)
  if (!hidden.includes('magazine')) push('/magazine/in-one-breath', CHANGE_FREQUENCY.article, 0.5)
  push('/magazine/articles', CHANGE_FREQUENCY.index, 0.7)
  push('/magazine/issues', CHANGE_FREQUENCY.index, 0.7)

  /**
   * The standing pages. Low priority next to a listing, but they have to be in
   * here: "add your business" is a page somebody searches for by name, and it
   * is the only route into the directory for a business that is not in it yet.
   */
  for (const slug of CONTENT_PAGE_SLUGS) {
    if (!hidden.includes(slug)) push(`/${slug}`, CHANGE_FREQUENCY.article, 0.5)
  }

  for (const path of ['/legal/privacy', '/legal/terms', '/credits']) {
    push(path, CHANGE_FREQUENCY.article, 0.4)
  }
  for (const slug of brands) push(`/brands/${slug}`, CHANGE_FREQUENCY.listing, 0.6)
  for (const slug of listings) push(`/directory/${slug}`, CHANGE_FREQUENCY.listing, 0.8)
  for (const slug of articles) push(`/magazine/articles/${slug}`, CHANGE_FREQUENCY.article, 0.6)
  for (const slug of issues) push(`/magazine/issues/${slug}`, CHANGE_FREQUENCY.issue, 0.5)

  return entries
}
