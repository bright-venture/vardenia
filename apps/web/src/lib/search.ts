import { publicFields } from './directory-public'
import { directoryDemos } from './review-listing'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'
import { dataLocale, type Locale } from '@vardenia/i18n'
import config from '../payload.config'
import type { Article, Business } from '../payload-types'
import { FIND_EVERY_CEILING, findByIdsInOrder, findEvery } from './find-every'
import { reportError } from './report'
import { SIMILARITY_THRESHOLD, bestFieldScore } from './search-text'
import { CARD_SELECT } from './listings'
import { withBrandCards } from './brand-collapse'

/**
 * Site search, across listings and editorial.
 *
 * # Fuzzy, and why in memory
 *
 * This was a Postgres `LIKE` over a few columns: the query had to appear
 * verbatim, so a typo or an Arabic word voweled differently found nothing. It now
 * ranks by trigram similarity (see search-text), so "resturant" still finds the
 * restaurants and Arabic matches whatever the diacritics.
 *
 * The ranking is done in memory over the published set rather than in the
 * database. That was written at a few dozen rows; production has since passed a
 * thousand, and it is still cheap because only the scored fields are fetched
 * (see "Light rows" below). It keeps the one rule that matters most exactly
 * where it already is: the draft filter. Every fetch runs `overrideAccess: false`, so Payload returns only
 * published documents and strips staff-only fields, and search cannot surface a
 * draft by construction because it is never handed one. A raw SQL ranking would
 * have to re-implement that filter and could get it wrong.
 *
 * This used to say the move to Postgres `pg_trgm` would be a change to this file
 * alone, with the scoring and its tests unchanged. Measured, it would not: see
 * `listingCandidates` below. pg_trgm scores differently enough to lose typo and
 * Arabic matches the tests pin, so adopting it is a decision about search
 * quality, not a drop-in.
 *
 * # Both collections, one query each
 *
 * A reader searching "Byblos" might mean the town, a hotel, or the article about
 * it. Splitting the results by type and showing both is more useful than
 * guessing which they meant, and avoids inventing a scoring rule to interleave
 * two things that have no common scale.
 */

/** Longer than a database column will ever usefully match, short enough to bound the query. */
const MAX_QUERY = 80

/** Enough to be a word. One letter matches most of the catalogue and means nothing. */
const MIN_QUERY = 2

/**
 * # Light rows, then full ones
 *
 * There was a `CANDIDATE_CAP` of 1,000 here, described as "comfortably above
 * the catalogue". Production passed it, and because it was a plain `limit`,
 * search simply stopped seeing every listing after the thousandth - no error,
 * no sign, just places that could not be found by name.
 *
 * Each of those thousand was also fetched at `depth: 1`, images joined, to
 * score two text fields and discard all but twelve.
 *
 * So the candidates are now read through `findEvery` with only the scored
 * fields selected and no depth, which is complete and a fraction of the data,
 * and full documents are loaded for the handful that are actually shown.
 *
 * The in-memory pass is still bounded, by findEvery's own ceiling. Reaching it
 * is reported rather than thrown, because a reader is waiting on this page - and
 * it is the same signal the old cap was meant to be: time for `pg_trgm`.
 *
 * The reader's query is deliberately not in the report. It is what somebody
 * typed, it is not needed to diagnose a ceiling, and it would sit in the error
 * table for as long as the row does.
 */
async function reportIncomplete(collection: string) {
  await reportError(new Error(`search stopped after ${FIND_EVERY_CEILING} ${collection}`), {
    source: 'search.candidates-incomplete',
    level: 'warning',
    extra: { collection },
  })
}

export interface SearchQuery {
  locale: Locale
  q: string
  limit?: number
  listingsPage?: number
  articlesPage?: number
}

/**
 * The query as we will actually use it, or null if there is nothing to search.
 *
 * `%` and `_` are wildcards in SQL `LIKE`. The ranking no longer runs a `LIKE`,
 * but stripping them still earns its place: they are punctuation to the matcher,
 * and a search for "100%" should compare on "100" rather than drag a stray
 * wildcard through every score. Whitespace is collapsed and the whole thing is
 * bounded so nothing enormous reaches the scorer.
 */
export function normaliseQuery(raw: string | null | undefined): string | null {
  if (!raw) return null

  const cleaned = raw.replace(/[%_]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY)

  return cleaned.length >= MIN_QUERY ? cleaned : null
}

const client = async () => getPayload({ config })

/**
 * Rank a fetched set by how well each doc's chosen fields match the query, keep
 * what clears the threshold, best first. The fetch is already ordered by the
 * page's own tiebreak (tier, then name, or date), and the sort here is stable, so
 * two equally-relevant results keep that order rather than jump around.
 */
export function rankByScore<T>(
  docs: T[],
  query: string,
  fields: (doc: T) => (string | null | undefined)[],
  limit: number,
  requestedPage: number,
  groupOf?: (doc: T) => string | null,
) {
  const all = docs
    .map((doc) => ({ doc, score: bestFieldScore(query, fields(doc)) }))
    .filter((entry) => entry.score >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score)
  // One entry per group (a brand's branches), its best match, before paging,
  // so the count and the pages stay honest.
  const seen = new Set<string>()
  const scored = all.filter(({ doc }) => {
    const group = groupOf?.(doc) ?? null
    if (group === null) return true
    if (seen.has(group)) return false
    seen.add(group)
    return true
  })

  const totalPages = Math.ceil(scored.length / limit)
  const page = Math.min(normaliseSearchPage(requestedPage), Math.max(1, totalPages))
  const offset = (page - 1) * limit
  return {
    docs: scored.slice(offset, offset + limit).map((entry) => entry.doc),
    totalDocs: scored.length,
    page,
    totalPages,
  }
}

/** Listings ranked by how well the query matches the name or tagline. */
type ListingCandidate = Pick<Business, 'id' | 'name' | 'tagline' | 'brand'>

/**
 * Every published listing's name and tagline in one locale, cached for an hour.
 *
 * # Why the candidates are cached, and not the results
 *
 * A search result is keyed on whatever somebody typed, which is an unbounded
 * set: caching per query would fill the store with entries nobody asks for
 * twice, the problem findListings already declines to cause. The candidates are
 * the opposite - ten locales, one entry each - and they are the expensive half.
 * With them warm, a search is a pass over memory and one read for the dozen
 * cards it shows, instead of three paged reads of the catalogue first.
 *
 * Tagged `businesses`, which hooks/revalidateListings clears on every publish,
 * edit and delete - so a listing is findable the moment it goes live, as it was
 * when this was uncached.
 *
 * # Why this is not pg_trgm yet
 *
 * lib/search-text ranks with folding and edit distance that Postgres's trigram
 * operators do not reproduce. Measured against the cases its tests pin, pg_trgm
 * missed four of ten: two transposition typos ("beruit", "byblso") and two
 * Arabic spellings (hamza on the alef, harakat). Moving the ranking into SQL
 * would trade those away for an index this catalogue does not need yet.
 *
 * # The ceiling
 *
 * Next will not cache an entry over 2MB, and says so on the console rather than
 * failing - search then reads the catalogue on every query, as it did before.
 * At 146KB for 1,277 listings in September 2026 that is roughly seventeen
 * thousand listings away, and it is the point at which ranking in memory should
 * give way to something in the database regardless.
 */
const listingCandidates = (locale: Locale) =>
  unstable_cache(
    async (): Promise<ListingCandidate[]> => {
      const payload = await client()
      const candidates = await findEvery<ListingCandidate>(payload, {
        collection: 'businesses',
        where: { slug: { not_in: directoryDemos } },
        locale: dataLocale(locale),
        depth: 0,
        // Paying listings first, then alphabetical - the same order the
        // directory uses, so equally-relevant results do not change rank by how
        // you arrived.
        sort: ['-tier', 'name'],
        overrideAccess: false,
        select: { name: true, tagline: true, slug: true, brand: true },
      })

      // Inside the cache, so it is said once per rebuild rather than on every
      // search for the hour the short answer is held.
      if (!candidates.complete) await reportIncomplete('listings')

      return candidates.docs.map((doc) => publicFields(doc, locale))
    },
    ['search-candidates', 'directory-v5', 'brands-v1', locale],
    { revalidate: 60 * 60, tags: ['businesses'] },
  )()

async function searchListings(locale: Locale, q: string, limit: number, page: number) {
  const payload = await client()
  const candidates = await listingCandidates(locale)

  // A restaurant brand shows once, as on Eat & Drink and the directory (21
  // December 2026): a brand with two or more branches is one brand card that
  // opens the brand page with its branches, even when one branch matched.
  const ranked = rankByScore(
    candidates,
    q,
    (doc) => [doc.name, doc.tagline],
    limit,
    page,
    (doc) => brandKey(doc.brand),
  )

  const docs = await findByIdsInOrder<Business>(
    payload,
    ranked.docs.map((doc) => doc.id),
    {
      collection: 'businesses',
      locale: dataLocale(locale),
      depth: 1,
      overrideAccess: false,
      // The card fields only (14 December 2026).
      select: CARD_SELECT,
    },
  )

  const shown = docs.map((doc) => publicFields(doc, locale))
  return { ...ranked, docs: await withBrandCards(payload, shown, locale) }
}

/** A listing's brand id, from a populated brand or its bare id; null when none. */
function brandKey(brand: unknown): string | null {
  if (brand === null || brand === undefined || brand === '') return null
  if (typeof brand === 'object') {
    const id = (brand as { id?: unknown }).id
    return id === undefined || id === null ? null : String(id)
  }
  return String(brand)
}

/**
 * Articles ranked by how well the query matches the title or excerpt.
 *
 * The body is deliberately not scored. It is Lexical rich text stored as JSON, so
 * matching over it matches the markup as readily as the prose - a search for
 * "text" would rank every article ever written. The title and excerpt are the
 * human summary and are what a reader is searching for.
 *
 * Not cached, unlike listings, and deliberately. Nothing invalidates an
 * `articles` tag - there is no revalidate hook on the Articles collection - so
 * a cached candidate set would keep a newly published article out of search for
 * up to an hour. It is also the cheap half: production had no articles when the
 * listings side was cached. Add the hook first if this ever needs caching.
 */
async function searchArticles(locale: Locale, q: string, limit: number, page: number) {
  const payload = await client()
  const candidates = await findEvery<Pick<Article, 'id' | 'title' | 'excerpt'>>(payload, {
    collection: 'articles',
    locale: dataLocale(locale),
    depth: 0,
    sort: ['-publishedAt', '-createdAt'],
    overrideAccess: false,
    select: { title: true, excerpt: true },
  })

  if (!candidates.complete) await reportIncomplete('articles')

  const ranked = rankByScore(candidates.docs, q, (doc) => [doc.title, doc.excerpt], limit, page)

  const docs = await findByIdsInOrder<Article>(
    payload,
    ranked.docs.map((doc) => doc.id),
    { collection: 'articles', locale: dataLocale(locale), depth: 1, overrideAccess: false },
  )

  return { ...ranked, docs }
}

export interface SearchResults {
  /** The cleaned query, or null when there was nothing worth running. */
  query: string | null
  listings: Awaited<ReturnType<typeof searchListings>>
  articles: Awaited<ReturnType<typeof searchArticles>>
  total: number
}

/** Reject malformed page numbers rather than treating "2junk" as page two. */
export function normaliseSearchPage(raw: unknown): number {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw))) return 1
  const page = Number(raw)
  return Number.isSafeInteger(page) && page > 0 ? page : 1
}

export async function search({
  locale,
  q,
  limit = 12,
  listingsPage = 1,
  articlesPage = 1,
}: SearchQuery): Promise<SearchResults> {
  const query = normaliseQuery(q)
  const pageSize = Number.isSafeInteger(limit) && limit > 0 ? limit : 12

  if (!query) {
    return {
      query: null,
      listings: { docs: [], totalDocs: 0, page: 1, totalPages: 0 },
      articles: { docs: [], totalDocs: 0, page: 1, totalPages: 0 },
      total: 0,
    }
  }

  // Both at once: they are independent queries and the page needs both before
  // it can render anything.
  const [listings, articles] = await Promise.all([
    searchListings(locale, query, pageSize, listingsPage),
    searchArticles(locale, query, pageSize, articlesPage),
  ])

  return {
    query,
    listings,
    articles,
    total: listings.totalDocs + articles.totalDocs,
  }
}
