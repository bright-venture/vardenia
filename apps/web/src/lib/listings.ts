import {
  DIRECTORY_COPY_VERSION,
  publicFields,
  directoryWhere,
  countExclusions,
  categoryOverrides,
} from './directory-public'
import { HOTEL_FACILITY_AMENITIES } from '@vardenia/core'
import { cache } from 'react'
import { hasUnverifiedKind } from './listing-search'
import { isPreviewBusiness } from './review-listing'
import { unstable_cache } from 'next/cache'
import { getPayload, type Payload, type Where } from 'payload'
import { dataLocale, type Locale } from '@vardenia/i18n'
import config from '../payload.config'
import { hiddenBranchIds, withBrandCards, withoutIds } from './brand-collapse'
import { HOME_PAGE_TIERS, tierLimits } from './tier-limits'
import type { Business, Media } from '../payload-types'
import { PUBLISHED_SQL } from '../access'
import { rawDb } from './db'
import { FIND_EVERY_CEILING, findByIdsInOrder, findEvery } from './find-every'
import { isOpenNow, publicWeeklyHours, type OpeningHour } from './hours'
import { reportError } from './report'
import { retrySoon } from './retry-soon'
import { connectionDrop, retryDeadConnection } from './db-connection-errors'
import type { NearbyPick } from './nearby'
import { NEAR_HERE, rankNearHere, rankSimilar, type Similar } from './similar'

/**
 * What a listing card reads (14 December 2026), for every grid: directory,
 * sections, search, related, featured, an issue's places and saved. A full
 * listing at depth 1 also loaded its gallery, menu, logo, brand, QR code,
 * issue, related listings and three hidden lists (room types, room dates,
 * magazine places) for each of 24 cards; this is what the cards and their
 * helpers use: ListingGrid/ListingCard, tripVerdicts (booking, opening hours,
 * subcategories, stay, seating areas) and withBrandCards (brand). Only the
 * hero image is an upload here, so depth 1 populates just that and the brand.
 */
export const CARD_SELECT = {
  slug: true,
  name: true,
  tagline: true,
  seo: { noIndex: true },
  category: true,
  subcategories: true,
  // The website's location (core website-location): cards, filters and
  // nearby read it. The magazine's governorate and city are not read here.
  region: true,
  town: true,
  townAr: true,
  townSlug: true,
  // The magazine region, only for an issue's places page, which lists them by
  // the magazine's own regions (magazine/issues/[slug]).
  governorate: true,
  location: true,
  verified: true,
  tier: true,
  heroImage: true,
  openingHours: true,
  booking: true,
  stay: true,
  seatingAreas: true,
  brand: true,
  _status: true,
} as const

/** The card read options shared by every grid read. */
const CARD_READ = { select: CARD_SELECT, joins: false } as const

/**
 * Read side for the public directory.
 *
 * Every query here runs with `overrideAccess: false`, which is what makes these
 * pages safe. Payload then applies the same rules an anonymous API caller gets:
 * drafts are filtered out at the database level, and the staff-only fields on
 * the Commercial tab are stripped from the result. A page cannot leak a contract
 * value by accident because it never receives one.
 */

export type ListingSummary = Awaited<ReturnType<typeof findListings>>['docs'][number]
export type Listing = NonNullable<Awaited<ReturnType<typeof findListingBySlug>>>

const client = async () => getPayload({ config })

/**
 * Wrapped in `cache()` because every detail page loads it twice.
 *
 * Next calls `generateMetadata` and the page component separately, and both need
 * the same document, so the naive version issued two identical queries to
 * Supabase for one page view. `cache()` dedupes them within a single request:
 * the second caller gets the first one's promise.
 *
 * This is per-request memoisation, not a cache with a lifetime. Nothing is held
 * between requests, so a published edit still shows up immediately.
 */
export const findListingBySlug = cache(async (slug: string, locale: Locale) => {
  const payload = await client()
  const result = await payload.find({
    collection: 'businesses',
    where: { slug: { equals: slug } },
    locale: dataLocale(locale),
    // Hero image, gallery, logo, menu, SEO image and the brand's name and slug
    // are all one level deep. Depth 2 (until 14 December 2026) also loaded the
    // related listings in full (branch of, paid with), the issue, the QR code
    // and each photo's uploader, one query each, on the busiest page.
    depth: 1,
    limit: 1,
    overrideAccess: false,
    // Nothing the page shows: staff-only and commercial fields, and the three
    // lists read elsewhere (rooms by lib/room-display) or never here.
    select: {
      branchOf: false,
      paidWith: false,
      qrCode: false,
      issue: false,
      submission: false,
      internalNotes: false,
      importBatch: false,
      roomTypeList: false,
      roomDateList: false,
      magazinePlaces: false,
      // Read below in one query. Left in, depth 1 loaded each gallery photo
      // with its own query: five photos, five queries; forty, forty.
      gallery: false,
    },
    joins: false,
  })
  const listing = result.docs[0]
  if (!listing) return null
  return {
    ...publicFields(listing, locale),
    gallery: await findGalleryPhotos(payload, listing.id, locale),
  }
})

/**
 * A listing's gallery photos in the owner's order, in two queries however many
 * there are: the ids, then every photo at once. The same photos the depth 1
 * read gave, read with the same rules (`overrideAccess: false`), so one the
 * public may not see is left out as before. Depth 0: a photo's own links stay
 * ids, as they did when it was populated one level down.
 */
async function findGalleryPhotos(payload: Payload, listingId: number, locale: Locale) {
  const ids = (await payload.findByID({
    collection: 'businesses',
    id: listingId,
    depth: 0,
    select: { gallery: true },
    overrideAccess: false,
    disableErrors: true,
  })) as { gallery?: (number | { id: number })[] | null } | null
  const photoIds = (ids?.gallery ?? []).map((photo) =>
    typeof photo === 'object' ? photo.id : photo,
  )
  return findByIdsInOrder<Media>(payload, photoIds, {
    collection: 'media',
    locale: dataLocale(locale),
    depth: 0,
    overrideAccess: false,
  })
}

export interface ListingQuery {
  locale: Locale
  category?: string
  /**
   * One of the category's own children, e.g. `hotels` under
   * `hospitality`. The section pages filter on this, which is why fifty-one
   * subcategories need no templates of their own.
   */
  subcategory?: string
  /**
   * The website region (one of the nine governorates, core website-location),
   * read from `?where=`. Named `governorate` as the filter always was.
   */
  governorate?: string
  /** A town's slug (`townSlug`, from `?city=`), in the chosen region. */
  city?: string
  /** Every one of these, not any. See the query below. */
  amenities?: string[]
  /**
   * Only places open right now, in Beirut time. Unlike every other filter this
   * is not a database clause: opening hours are structured per-day text, and the
   * answer depends on the current minute, so it is evaluated in memory with
   * isOpenNow and the query is never cached (see findListings).
   */
  openNow?: boolean
  /** Only places that take bookings through Vardenia (`booking.enabled`). */
  /**
   * 'book': takes bookings through Vardenia. 'walk-in': does not (Restaurants
   * only, ignored elsewhere). Absent: no narrowing.
   */
  bookable?: 'book' | 'walk-in'
  page?: number
  perPage?: number
}

/**
 * How long a directory result stays cached.
 *
 * # This number governs far more than it looks like it does
 *
 * It was sixty seconds, and it silently set the ISR window for every page that
 * reads a listing. Next takes the *minimum* of a page's own `revalidate` and
 * the shortest cache entry that page consumes, so `export const revalidate =
 * 3600` on directory/[slug] and on the homepage were both being clamped back to
 * sixty by this constant. The build manifest is where that shows:
 *
 *   before   /en 60   /en/directory/beit-douma 60   (both declare 3600)
 *   after    /en 3600 /en/directory/beit-douma 3600
 *
 * So the comment that used to sit here - "matches the 60s on every other public
 * page" - had cause and effect backwards. Nothing else chose sixty seconds.
 * This did, for everything.
 *
 * # An hour is not staler than a minute here
 *
 * Every entry below is tagged `businesses`, and publishing a listing fires
 * `revalidateTag('businesses')` from hooks/revalidateListings. An edit clears
 * these immediately whatever this number says. The window only decides how
 * often an unchanged page is rebuilt from scratch - and a rebuild means loading
 * payload.config, measured at 4,158ms and 337MB.
 *
 * At sixty seconds the homepage alone was entitled to 1,440 rebuilds a day to
 * produce an identical page. That is the cost this removes; freshness was never
 * what the sixty seconds was buying.
 */
// A day since 14 December 2026, with the pages (see magazine/page.tsx): edits
// clear these by tag, so the window only bounds an unchanged page's rebuilds.
const LISTINGS_TTL = 60 * 60 * 24

/**
 * Cached across requests, and this is the one that mattered most.
 *
 * /directory reads `searchParams`, which makes it impossible to prerender the
 * results the way every other page is prerendered. Without a cache of its own
 * that meant a full round trip to the database on every single view. Measured
 * against production with the real Supabase connection:
 *
 *     homepage         ~6ms      prerendered
 *     magazine         ~5ms      prerendered, ISR
 *     listing detail   ~5ms      prerendered, ISR
 *     /directory     ~350ms      uncached, every request
 *
 * The directory is the page a reader lands on from a printed QR code and the
 * one they browse, so it was the slowest page for the most common journey.
 *
 * The key covers every input that changes the result. Filters are drawn from a
 * fixed taxonomy and a fixed list of governorates, so the number of distinct
 * keys is bounded and small - this cannot grow without limit from crafted query
 * strings, because anything not in the taxonomy simply returns nothing and
 * caches that.
 *
 * Tagged `businesses` so a future `revalidateTag` on publish can clear it
 * immediately rather than waiting out the window.
 *
 * # No composite index, and that is measured rather than assumed
 *
 * Every column filtered on here is indexed on its own, and a filtered read
 * touches three at once, so a composite on `(category, governorate, _status)`
 * is the obvious next move. Against production on 2026-09-03:
 *
 *   Index Scan using businesses_category_idx  (actual time=0.136..0.588 rows=62)
 *     Filter: (_status = 'published' AND governorate = 'matn')
 *     Rows Removed by Filter: 84
 *   Planning Time: 2.752 ms
 *   Execution Time: 0.755 ms
 *
 * Planning already costs three and a half times what execution does, and each
 * extra index makes planning slower - so a composite would be a net loss at
 * this size. `Rows Removed by Filter` scales with category size, so re-run that
 * EXPLAIN when execution time overtakes planning time. That is the trigger, not
 * a row count somebody picked.
 */
/**
 * Translate the public filter set into a Payload `where`.
 *
 * Extracted so the grid, the map and anything else that lists places apply
 * identical filters. A filtered map that quietly disagreed with the list beside
 * it - one amenity handled differently, say - would be worse than no map at all,
 * and the amenity intersection below is subtle enough that a second hand-written
 * copy would drift from this one within a release or two.
 */
export async function buildListingWhere(
  payload: Awaited<ReturnType<typeof client>>,
  {
    category,
    subcategory,
    governorate,
    city,
    amenities,
    bookable,
  }: Pick<
    ListingQuery,
    'category' | 'subcategory' | 'governorate' | 'city' | 'amenities' | 'bookable'
  >,
): Promise<Where> {
  const where: Where = {}

  /**
   * `subcategories`, plural, and `in` rather than `equals`.
   *
   * The field is `hasMany`, so a listing carries a list and the query asks
   * whether the wanted slug is in it. The singular name is not merely wrong,
   * it throws - "the following path cannot be queried" - and it threw from
   * inside the Suspense boundary, so the page still answered 200 with the
   * failure buried in the streamed body. Worth remembering: a 200 from a
   * streamed route says nothing about whether the query ran.
   */

  // The website's region and town (18 December 2026), never the magazine's.
  if (governorate) where.region = { equals: governorate }
  if (city) where.townSlug = { equals: city }
  // The same switch the Book panel reads; public, like the rest of the rules.
  if (bookable === 'book') where['booking.enabled'] = { equals: true }
  // Walk-in only is a Restaurants choice (booking off, or never set up, so a
  // listing with no booking group counts). Other kinds keep ignoring it.
  if (bookable === 'walk-in' && subcategory === 'restaurants') {
    where['booking.enabled'] = { not_equals: true }
  }

  /**
   * Every amenity, not any of them.
   *
   * A reader who ticks "wheelchair accessible" and "pool" wants both. `in`
   * is an OR, so the list would grow with each tick - the opposite of what a
   * filter does, and for the accessibility one in particular a list that
   * grows as you narrow it is actively misleading.
   *
   * # Why Payload cannot express it
   *
   * There is no operator for it. Checked against the running database rather
   * than assumed: `all` throws ("adapter.operators[queryOperator] is not a
   * function" - the Postgres adapter does not implement it), `in` gives OR,
   * and an `and` of two `equals` on the same field returns nothing, because
   * both conditions land on one join of the amenities table and no single
   * row can be two values at once.
   *
   * So the matching ids are found first - see `idsWithEveryAmenity` - and the
   * listing query is then constrained to them, which keeps pagination and the
   * total count honest where filtering the fetched page afterwards would not.
   */
  if (amenities?.length) {
    const ids = await idsWithEveryAmenity(payload, amenities)

    // An id that cannot exist, rather than an empty `in` - Payload treats
    // that as no constraint at all and would return the whole catalogue for
    // a filter that matched nothing.
    where.id = ids.length ? { in: ids } : { equals: -1 }
  }

  return directoryWhere(
    where,
    category,
    subcategory,
    Boolean(amenities?.length || where['booking.enabled']),
  )
}

/**
 * Ids of the published listings that carry every one of `amenities`.
 *
 * # One query instead of one per amenity
 *
 * This used to run a Payload query per amenity, in sequence, each returning
 * every listing with that amenity as a whole document, and then fold the id
 * lists together in Node. Three ticks was three round trips to Frankfurt
 * carrying the full rows of every listing with a pool, then every one with a
 * sea view, to keep the few that had both.
 *
 * Now the database does the intersection: group the amenity rows by listing
 * and keep the listings with as many distinct matches as amenities asked for.
 * One round trip, ids only.
 *
 * # Access is still Payload's
 *
 * Raw SQL skips access control, so it restates the public rule as
 * `PUBLISHED_SQL` - pinned to `publishedStaffOrOwned` by a test in
 * access/index.test. That is an economy here, not the boundary: these ids only
 * narrow a `payload.find` that still runs with `overrideAccess: false`, so a
 * draft id that slipped through would still not be returned.
 *
 * # If the query fails
 *
 * The listings are the page, so a failure here should not empty it. The error
 * is reported and the intersection falls back to the per-amenity reads it
 * replaced, which are slow and correct.
 */
async function idsWithEveryAmenity(
  payload: Awaited<ReturnType<typeof client>>,
  amenities: string[],
): Promise<(number | string)[]> {
  // Distinct, because the query counts distinct matches: `has=pool,pool`
  // would otherwise need two matches from a listing that can only have one.
  const wanted = [...new Set(amenities)]

  try {
    const db = rawDb(payload)
    const businesses = `"${db.schema}"."${db.table('businesses')}"`
    const amenityRows = `"${db.schema}"."${db.table('businesses_amenities')}"`
    const facilityRows = `"${db.schema}"."${db.table('businesses_facilities')}"`
    const facilityPairs = facilityAmenityPairs()

    const { rows } = await db.pool.query(
      // A hotel's facility counts as the amenity it answers (core
      // HOTEL_FACILITY_AMENITIES): "Outdoor pool" is a Pool. Facilities exist
      // on hotels only, so no other kind is touched.
      `select t.id from (select a.parent_id as id, a.value::text as token from ${amenityRows} a where a.value::text = any($1::text[]) union select f.parent_id as id, m.amenity as token from ${facilityRows} f join unnest($3::text[], $4::text[]) as m(facility, amenity) on m.facility = f.value::text where m.amenity = any($1::text[])) t join ${businesses} b on b.id = t.id where ${PUBLISHED_SQL} group by t.id having count(distinct t.token) = $2`,
      [wanted, wanted.length, facilityPairs.facilities, facilityPairs.amenities],
    )
    return rows.map((row) => row.id as number)
  } catch (error) {
    await reportError(error, { source: 'listings.amenity-filter', extra: { amenities: wanted } })
    return idsWithEveryAmenityThroughPayload(payload, wanted)
  }
}

/** HOTEL_FACILITY_AMENITIES as two parallel lists, one row per facility, for the query above. */
export function facilityAmenityPairs(): { facilities: string[]; amenities: string[] } {
  const facilities: string[] = []
  const amenities: string[] = []
  for (const [amenity, list] of Object.entries(HOTEL_FACILITY_AMENITIES)) {
    for (const facility of list) {
      facilities.push(facility)
      amenities.push(amenity)
    }
  }
  return { facilities, amenities }
}

/** The per-amenity reads the query above replaced, kept as its fallback. */
async function idsWithEveryAmenityThroughPayload(
  payload: Awaited<ReturnType<typeof client>>,
  amenities: string[],
): Promise<(number | string)[]> {
  // Asserted rather than annotated, or TypeScript narrows it to `null` for good
  // at the initialiser and types the fold below as operating on `never`.
  let intersection = null as Set<string> | null
  const byKey = new Map<string, number | string>()

  for (const slug of amenities) {
    // `slug` is selected only because `id` cannot be - it always comes back -
    // and selecting nothing would return whole documents.
    const matching = await findEvery<{ id: number | string }>(payload, {
      collection: 'businesses',
      // Or a hotel facility that answers it (core HOTEL_FACILITY_AMENITIES).
      where: HOTEL_FACILITY_AMENITIES[slug]
        ? {
            or: [
              { amenities: { in: [slug] } },
              { facilities: { in: [...HOTEL_FACILITY_AMENITIES[slug]!] } },
            ],
          }
        : { amenities: { in: [slug] } },
      depth: 0,
      overrideAccess: false,
      select: { slug: true },
    })

    const ids = new Set<string>()
    for (const doc of matching.docs) {
      ids.add(String(doc.id))
      byKey.set(String(doc.id), doc.id)
    }
    intersection =
      intersection === null ? ids : new Set([...intersection].filter((id) => ids.has(id)))

    if (intersection.size === 0) break
  }

  return [...(intersection ?? [])].map((key) => byKey.get(key) as number | string)
}

type OpenNowCandidate = Pick<Business, 'id' | 'openingHours' | 'subcategories'>
type OpenNowFilters = { category?: string; subcategory?: string; governorate?: string }

/**
 * Every listing matching `where`, with only its opening hours, in page order.
 *
 * # Every candidate, and only its hours
 *
 * This read `limit: 1000, pagination: false`, which Payload truncates without
 * saying so (see lib/find-every). Production passed 1,000 published listings,
 * so `/directory?open=1` was quietly testing the first thousand and never the
 * rest. It also fetched each of them at `depth: 1`, images joined, to read one
 * field. So the whole set is read through `findEvery` with only the hours
 * selected, and findListings loads full documents for the one page it shows.
 *
 * When this stops being cheap, a scheduled "open now" materialisation is
 * where it goes.
 */
async function readOpenNowCandidates(
  payload: Awaited<ReturnType<typeof client>>,
  where: Where,
  locale: Locale,
  filters: OpenNowFilters,
): Promise<OpenNowCandidate[]> {
  const candidates = await findEvery<OpenNowCandidate>(payload, {
    collection: 'businesses',
    where,
    locale: dataLocale(locale),
    depth: 0,
    sort: LISTING_SORT,
    overrideAccess: false,
    select: { openingHours: true, subcategories: true, slug: true },
  })

  /**
   * A reader is looking at this list, so it is not worth a 500. It is still
   * wrong, and the one thing it must not do is be wrong silently - so staff
   * hear about it, and the fix on that day is the materialisation above rather
   * than a bigger ceiling.
   */
  if (!candidates.complete) {
    await reportError(
      new Error(`open-now stopped after ${FIND_EVERY_CEILING} candidate listings`),
      { source: 'listings.open-now-incomplete', level: 'warning', extra: { ...filters } },
    )
  }

  return candidates.docs.map((doc) => publicFields(doc, locale))
}

/**
 * The open-now candidates for a section, region or kind of place, cached.
 *
 * Every `?open=1` view used to read every matching listing's hours from
 * Frankfurt on every request - three paged reads for the whole directory -
 * because the answer depends on the minute and so could not be cached. But
 * only the answer does. Which listings match and when they open changes when
 * somebody edits a listing, and that already clears the `businesses` tag.
 *
 * So the set is cached for the hour like the grid it sits in, and the clock is
 * applied to it per request by findListings. A cached set cannot show a closed
 * place as open; the worst a stale one could do is miss an edit to someone's
 * hours, and the tag means it does not.
 *
 * # The same key space as the grid
 *
 * Category, kind and region only - the filters findListings already caches -
 * because those are bounded. City and amenities multiply the keys
 * past usefulness, and those views read directly, as the grid does.
 *
 * Keyed on locale, though no hours are translated: the set is in page order,
 * and page order sorts on `name`, which is.
 *
 * # Size
 *
 * Measured in September 2026: 37KB for the whole directory, because only 2 of
 * 1,277 published listings had any hours. A day's row is about 100 bytes, so a
 * full week on every listing would make the directory-wide entry about 0.9MB -
 * inside Next's 2MB limit, with less room than the search candidates have.
 * Split shifts are what would push it over. If an entry does exceed the limit,
 * Next declines to cache it and says so on the console, and that view reads
 * directly, as every open-now view did before this.
 */
const openNowCandidates = ({ locale, ...filters }: OpenNowFilters & { locale: Locale }) =>
  unstable_cache(
    async () => {
      const payload = await client()
      const where = await buildListingWhere(payload, filters)
      return readOpenNowCandidates(payload, where, locale, filters)
    },
    [
      'open-now-candidates-v6',
      locale,
      filters.category ?? '',
      filters.subcategory ?? '',
      filters.governorate ?? '',
    ],
    { revalidate: LISTINGS_TTL, tags: ['businesses'] },
  )()

/**
 * Gold, then silver, then bronze, then alphabetical: every magazine listing
 * above every website-only one. Tier ranking lives in packages/core; this is
 * the crude version until the list page grows real relevance sorting.
 */
// Stable page boundaries even when two businesses have the same tier and name.
const LISTING_SORT = ['-tier', 'name', 'id']

export async function findListings({
  locale,
  category,
  subcategory,
  governorate,
  city,
  amenities,
  openNow,
  bookable,
  page = 1,
  perPage = 24,
}: ListingQuery) {
  const run = async () => {
    const payload = await client()

    const filtered = await buildListingWhere(payload, {
      category,
      subcategory,
      governorate,
      city,
      amenities,
      bookable,
    })
    // One card per restaurant brand: its other matching branches are left out
    // of the query (lib/brand-collapse, brands and branches PRD step 3).
    // The same for every page of a filter, so it is worked out once per filter
    // and language (14 December 2026), not once per page number: each page's
    // own cache entry used to repeat it. Not cached past the bounded filters
    // (amenity mixes are unbounded, see `cacheable` below).
    const findHidden = () => hiddenBranchIds(payload, filtered, LISTING_SORT)
    const hidden = amenities?.length
      ? await findHidden()
      : await unstable_cache(
          findHidden,
          [
            'hidden-branches-v6',
            locale,
            category ?? '',
            subcategory ?? '',
            governorate ?? '',
            city ?? '',
            bookable ?? '',
          ],
          { revalidate: LISTINGS_TTL, tags: ['businesses'] },
        )()
    const where = withoutIds(filtered, hidden)

    if (openNow) {
      /**
       * Open-now is evaluated against the live minute in Beirut, so the answer
       * is never cached (see `cacheable` below) and the whole matching set is
       * filtered here rather than page by page - filtering one page would leave
       * short pages and a wrong total. Then the open set is paginated in
       * memory, so the count and the page controls stay honest.
       *
       * What is cached is the question: which listings match, and what their
       * hours are. See `openNowCandidates`. The clock is read here, per request,
       * so a cached set can never show a closed place as open.
       */
      const filters = { category, subcategory, governorate }
      const candidates =
        !city && !amenities?.length && !bookable
          ? await openNowCandidates({ locale, ...filters })
          : await readOpenNowCandidates(payload, where, locale, filters)

      const hiddenSet = new Set(hidden)
      const open = candidates.filter(
        (doc) =>
          !hiddenSet.has(String(doc.id)) &&
          isOpenNow(
            publicWeeklyHours(doc.openingHours, doc.subcategories) as
              OpeningHour[] | null | undefined,
          ) === true,
      )
      const totalDocs = open.length
      const totalPages = Math.max(1, Math.ceil(totalDocs / perPage))
      const current = Math.min(Math.max(1, page), totalPages)
      const start = (current - 1) * perPage

      const docs = await findByIdsInOrder<Business>(
        payload,
        open.slice(start, start + perPage).map((doc) => doc.id),
        {
          collection: 'businesses',
          locale: dataLocale(locale),
          depth: 1,
          overrideAccess: false,
          // A join field left out of `select` is not read.
          select: CARD_SELECT,
        },
      )

      return {
        docs: await withBrandCards(
          payload,
          docs.map((doc) => publicFields(doc, locale)),
          locale,
        ),
        totalDocs,
        totalPages,
        page: current,
        limit: perPage,
        hasNextPage: current < totalPages,
        hasPrevPage: current > 1,
        pagingCounter: start + 1,
        nextPage: current < totalPages ? current + 1 : null,
        prevPage: current > 1 ? current - 1 : null,
      }
    }

    const result = await payload.find({
      collection: 'businesses',
      where,
      locale: dataLocale(locale),
      depth: 1,
      page,
      limit: perPage,
      sort: LISTING_SORT,
      overrideAccess: false,
      ...CARD_READ,
    })
    return {
      ...result,
      docs: await withBrandCards(
        payload,
        result.docs.map((doc) => publicFields(doc, locale)),
        locale,
      ),
    }
  }

  /**
   * Cached only while the number of possible keys stays small.
   *
   * The cache exists because `/directory` cost a 350ms round trip on every view.
   * That is worth paying for on the handful of views most people actually see -
   * a section, optionally narrowed by kind or by governorate.
   *
   * Past that the arithmetic turns: seven categories times fifty-one
   * subcategories times eight governorates times twenty-eight cities times
   * any combination of sixteen amenities is not a bounded
   * set in any useful sense. Caching it would fill the store with entries nobody
   * asks for twice, and evict the ones everybody asks for constantly.
   *
   * So a deeply filtered view queries directly. It is rarer, it is a person
   * genuinely narrowing something down, and 350ms is a fair price for it.
   */
  // openNow is excluded too: its answer changes by the minute, so caching it for
  // an hour would show a closed place as open for most of that hour.
  const cacheable = !city && !amenities?.length && !openNow

  if (!cacheable) return run()

  return unstable_cache(
    run,
    [
      'listings',
      DIRECTORY_COPY_VERSION,
      locale,
      category ?? '',
      subcategory ?? '',
      governorate ?? '',
      // A switch, so it doubles the keys rather than multiplying them.
      bookable ?? '',
      String(page),
      String(perPage),
    ],
    { revalidate: LISTINGS_TTL, tags: ['businesses'] },
  )()
}

/**
 * Run a grouped count over published listings and return it as a map.
 *
 * `build` receives the quoted table names and returns the query. Every value in
 * it is a bound parameter; the only interpolated text is the table names, which
 * come from lib/db rather than from a caller, and `PUBLISHED_SQL`.
 *
 * Everything else in this file reads through Payload with `overrideAccess:
 * false`, so Payload applies the access rule. These cannot - Payload has no
 * grouping - so they restate it, as `PUBLISHED_SQL` from access/index, where it
 * sits beside the rule and is pinned to it by a test.
 *
 * # What the GROUP BY costs
 *
 * These were the largest reads in the app: every published listing in a
 * section, fetched to be counted in Node. Now the database returns eight rows.
 * The price is reaching past Payload, into table and column names that are not
 * its public API, and lib/db is where that trade is argued and guarded.
 *
 * # It returns null rather than throwing
 *
 * A count decorates a page; it must not take one down. If the schema moved
 * under this - a renamed column, a Payload upgrade that changed the adapter -
 * the error is reported and the caller gets `null`, which both ListingFilters
 * and SubcategoryTiles render as "not counted". Reported as an error rather
 * than a warning, because unlike a ceiling it means something is broken;
 * except a dropped database connection, which is a warning (and a dead one is
 * tried once more), see lib/db-connection-errors.
 *
 * # A failure is never cached (21 December 2026)
 *
 * The callers keep the counts in unstable_cache for a day. A `null` returned
 * inside the cache was stored like an answer, so one connection timeout on a
 * cold start hid every count until the next listing edit (Sentry
 * JAVASCRIPT-NEXTJS-N, 32 times on production). Now the cached function throws
 * (CountFailed), so nothing is stored and the previous counts stay served, and
 * `cachedCounts` turns that into `null` outside the cache.
 */
class CountFailed extends Error {}

/** A cached count, or null when it failed, without ever caching the failure. */
async function cachedCounts(
  read: () => Promise<Record<string, number>>,
): Promise<Record<string, number> | null> {
  try {
    return await read()
  } catch (error) {
    // By message too: the cache may hand back a copy of the error object.
    if (error instanceof CountFailed || (error instanceof Error && error.message === COUNT_FAILED))
      return null
    throw error
  }
}
const COUNT_FAILED = 'count failed'

/** For unstable_cache: the counts, or a throw so a failure is not stored. */
async function countOrThrow(counted: Promise<Record<string, number> | null>) {
  const counts = await counted
  if (!counts) throw new CountFailed(COUNT_FAILED)
  return counts
}

async function countPublished(
  source: string,
  build: (tables: { businesses: string; subcategories: string }) => {
    sql: string
    values: unknown[]
  },
  extra: Record<string, unknown>,
): Promise<Record<string, number> | null> {
  try {
    const db = rawDb(await client())
    const { sql, values } = build({
      businesses: `"${db.schema}"."${db.table('businesses')}"`,
      subcategories: `"${db.schema}"."${db.table('businesses_subcategories')}"`,
    })
    // A connection that died while idle is tried once more on a fresh one
    // (lib/db-connection-errors); a connection timeout is not.
    const { rows } = await retryDeadConnection(() => db.pool.query(sql, values))

    const counts: Record<string, number> = {}
    for (const row of rows) {
      if (typeof row.key === 'string') counts[row.key] = Number(row.n)
    }
    return counts
  } catch (error) {
    // A dropped connection is the network's, not a broken query: a warning
    // (Sentry JAVASCRIPT-NEXTJS-P, N, D and 7, 16 December 2026).
    const level = connectionDrop(error) ? 'warning' : undefined
    await reportError(error, { source, extra, ...(level ? { level } : {}) })
    await retrySoon()
    return null
  }
}

/**
 * How many listings each governorate holds, for the chips above the grid.
 *
 * # The problem this solves
 *
 * The governorate row offered eight identical-looking choices, six of which
 * returned nothing. A reader tapped Beirut, got "No places found", and had no
 * way to have known - so the row read as broken rather than as empty. A number
 * beside each label turns a dead end into a decision made before the tap.
 *
 * # Scoped to the section, deliberately not to every filter
 *
 * The count answers "how many Stay listings are in Beirut", not "how many
 * survive all of your current filters". That is a real limitation: with an
 * amenity applied, a chip reading 12 can still yield 3.
 *
 * It is the right trade anyway. A zero is never wrong - a governorate with no
 * listings in this section has none under any additional filter either - so the
 * dead end that prompted this is still prevented. And the alternative is
 * recomputing eight counts against the full filter set on every view, including
 * the amenity intersection that already costs one query per amenity. That would
 * make the cheap common case pay for the rare one.
 *
 * # Counted by the database
 *
 * This fetched the governorate of every published listing in the section and
 * tallied them in Node - 749 rows over the wire for Eat & Drink, 1,277 for the
 * directory, to produce eight numbers. It is now a `GROUP BY` that returns the
 * eight numbers. See `countPublished` for what that costs in exchange.
 *
 * # Not per locale
 *
 * Governorate, category, subcategories and `_status` are none of them
 * localised, so the numbers are the same in every language. The cache used to
 * be keyed on locale anyway, holding ten identical copies of each count; the
 * `locale` argument went with it.
 */
export async function countByGovernorate(filter: {
  category?: string
  subcategory?: string
}): Promise<Record<string, number> | undefined> {
  return countByPlace('region', filter)
}

/** A town on the website that has published listings, and how many. */
export interface TownCount {
  slug: string
  /** The website region it is in. */
  region: string
  en: string
  /** Google's (or our) Arabic name; '' when none, and the English is shown. */
  ar: string
  n: number
}

/** The separator inside one counted row's key: chr(1), which no name holds. */
const SEP = String.fromCharCode(1)

/**
 * The towns with published listings, per region, with their counts, so the
 * Filters sheet offers every town of the chosen region that has a place
 * (18 December 2026). Towns are Google's, so the list comes from the
 * listings rather than a fixed table: a town with none is simply not offered.
 */
export async function countTowns(filter: {
  category?: string
  subcategory?: string
}): Promise<TownCount[] | undefined> {
  const counts = await countByPlace('town', filter)
  if (!counts) return undefined
  return Object.entries(counts)
    .map(([key, n]) => {
      const [region = '', slug = '', en = '', ar = ''] = key.split(SEP)
      return { region, slug, en, ar, n }
    })
    .filter((town) => town.region && town.slug && town.en)
    .sort((a, b) => a.en.localeCompare(b.en))
}

async function countByPlace(
  column: 'region' | 'town',
  {
    category,
    subcategory,
  }: {
    category?: string
    subcategory?: string
  },
): Promise<Record<string, number> | undefined> {
  const run = () =>
    countPublished(
      `listings.${column}-counts`,
      ({ businesses, subcategories }) => {
        const values: unknown[] =
          category || subcategory ? [countExclusions, categoryOverrides] : [countExclusions]
        const where = [
          PUBLISHED_SQL,
          'b.slug <> all($1::text[])',
          'b.region is not null',
          ...(column === 'town' ? ['b.town_slug is not null'] : []),
        ]

        if (category) {
          values.push(category)
          where.push(`coalesce($2::jsonb -> b.slug ->> 0,b.category::text) = $${values.length}`)
        }
        // A listing may carry several subcategories, so this is a membership
        // test rather than a join - a join would count it once per match.
        if (subcategory) {
          values.push(subcategory)
          where.push(
            `exists (select 1 from ${subcategories} s where s.parent_id = b.id and coalesce($2::jsonb -> b.slug ->> 1,s.value::text) = $${values.length})`,
          )
        }

        // A town is one row per region and slug, with its names in the key.
        const select =
          column === 'town'
            ? `concat_ws(chr(1), b.region::text, b.town_slug, min(b.town), coalesce(min(b.town_ar), ''))`
            : 'b.region::text'
        const group = column === 'town' ? 'b.region, b.town_slug' : '1'
        return {
          sql: `select ${select} as key, count(*)::int as n from ${businesses} b where ${where.join(' and ')} group by ${group}`,
          values,
        }
      },
      { category, subcategory },
    )

  /**
   * Always cacheable, unlike findListings, because the key space is bounded:
   * seven categories times fifty-one subcategories. Tagged with `businesses` so
   * publishing a listing updates the numbers on the same revalidation the grid
   * already uses - a count that disagrees with the grid below it is worse than
   * no count.
   */
  const counts = await cachedCounts(
    unstable_cache(
      () => countOrThrow(run()),
      [`${column}-counts-v7`, category ?? '', subcategory ?? ''],
      { revalidate: LISTINGS_TTL, tags: ['businesses'] },
    ),
  )

  // `undefined` out, because that is what ListingFilters reads as "not
  // counted" and renders as no number.
  return counts ?? undefined
}

/**
 * The listings a venue has paid to have shown.
 *
 * This is the visible half of what the platinum tier buys - the home page draws
 * a band of these above everything else. The other half needs no query at all:
 * every listing grid sorts on `-tier` first, so a platinum listing, then a gold
 * one, rises to the top of its section without anything here. Platinum includes
 * the magazine page, so
 * the band only ever holds magazine listings.
 *
 * # Why it is its own query rather than a filter on the homepage grid
 *
 * The band has to be able to disappear. A "Featured" heading over an empty row
 * advertises that nobody has bought anything, and for most of the first year
 * there will be nothing in it - so the page asks for these separately and drops
 * the whole section when the answer is empty, the way the magazine band already
 * does. Folding it into the main grid would mean either showing free listings
 * under a paid heading, or a heading with nothing beneath it.
 */
export async function findFeaturedListings({
  locale,
}: {
  locale: Locale
}): Promise<ListingSummary[]> {
  const run = async (): Promise<ListingSummary[]> => {
    const payload = await client()
    // As many places as the admin's Tiers page sets. Saving that page clears
    // this cache (globals/Settings), so a new number shows straight away.
    const { maxPlatinum: limit } = await tierLimits(payload)

    const result = await payload.find({
      collection: 'businesses',
      where: { tier: { in: HOME_PAGE_TIERS } },
      locale: dataLocale(locale),
      depth: 1,
      ...CARD_READ,
      limit,
      pagination: false,
      // Drafts are excluded by the collection's own access rule, not here.
      overrideAccess: false,
      // All platinum, so this orders the band by name.
      sort: ['name'],
    })

    // `pagination: false` returns every match whatever the limit, so cut it
    // here: if the places were lowered, the band still shows only that many.
    return (result.docs as ListingSummary[]).slice(0, limit).map((doc) => publicFields(doc, locale))
  }

  return unstable_cache(run, ['featured-listings', DIRECTORY_COPY_VERSION, locale], {
    revalidate: LISTINGS_TTL,
    tags: ['businesses'],
  })()
}

/**
 * How many listings sit under each subcategory of one section.
 *
 * The section page opens on a row of subcategory tiles rather than on listings,
 * and a tile that leads to nothing is the dead end this number prevents: a
 * reader who picks "Private Villas" and lands on an empty page has been sent
 * there by us. With the count on the tile the choice is informed before it is
 * made, and an empty subcategory is shown with a nought rather than as a link.
 *
 * A `GROUP BY` over the subcategory table, like `countByGovernorate` above. It
 * takes no filter state, deliberately - these are the counts for the section as
 * a whole, which is the only moment the tiles are shown - and no locale, for
 * the same reason as above.
 *
 * `null` when the count fails, and it matters more here than on a chip: the
 * tiles decide from these counts which kinds of place are links at all, so a
 * subcategory wrongly counted as nought would become unreachable. `null` tells
 * SubcategoryTiles it does not know, and it links every tile.
 */
export async function countBySubcategory({
  category,
}: {
  category: string
}): Promise<Record<string, number> | null> {
  const run = () =>
    countPublished(
      'listings.subcategory-counts',
      ({ businesses, subcategories }) => ({
        /**
         * `count(distinct b.id)`, not `count(*)`: a listing is one listing, and
         * should not count twice under a kind of place it somehow carries
         * twice. The in-memory tally it replaced did count it twice. No row in
         * either database carries a duplicate, so no number changes today.
         */
        sql: `select coalesce($3::jsonb -> b.slug ->> 1,s.value::text) as key, count(distinct b.id)::int as n from ${businesses} b join ${subcategories} s on s.parent_id = b.id where ${PUBLISHED_SQL} and b.slug <> all($2::text[]) and coalesce($3::jsonb -> b.slug ->> 0,b.category::text) = $1 group by 1`,
        values: [category, countExclusions, categoryOverrides],
      }),
      { category },
    )

  return cachedCounts(
    unstable_cache(() => countOrThrow(run()), ['subcategory-counts-v6', category], {
      revalidate: LISTINGS_TTL,
      tags: ['businesses'],
    }),
  )
}

/**
 * How many printed codes exist, for the homepage masthead's third figure.
 *
 * The masthead deliberately showed two stats and refused a third, because the
 * commissioned design's "printed codes" number was invented and every other
 * figure on the site is measured. The redesign wants the third stat, so this
 * makes it real rather than fabricated: a count of the qr-codes collection.
 *
 * `overrideAccess: true` because a count is an aggregate, not a document - it
 * leaks no code and no listing - and the anonymous read rules on the collection
 * would otherwise return zero. Cached on the same hour the rest of the homepage
 * is, so it is one extra round trip to Frankfurt per hour, not per view.
 */
/**
 * The active printed code of each listing given, for the home page's "In print"
 * block and scan sequence, which show one real code that resolves.
 *
 * `overrideAccess` because the QR collection is staff-only to read (it holds
 * redirect targets and scan counts). Only the code string leaves here, and that
 * string is printed in the magazine for anyone to read.
 */
export async function printedCodes(businessIds: number[]): Promise<Map<number, string>> {
  const codes = new Map<number, string>()
  if (businessIds.length === 0) return codes

  const payload = await client()
  const result = await payload
    .find({
      collection: 'qr-codes',
      where: { and: [{ business: { in: businessIds } }, { active: { equals: true } }] },
      depth: 0,
      limit: businessIds.length * 2,
      pagination: false,
      overrideAccess: true,
      select: { code: true, business: true },
    })
    .catch(() => null)

  for (const doc of result?.docs ?? []) {
    const business = doc.business
    const id = typeof business === 'object' && business !== null ? business.id : business
    if (typeof id === 'number' && doc.code && !codes.has(id)) codes.set(id, doc.code)
  }
  return codes
}

export async function countCodes(): Promise<number> {
  const run = async () => {
    const payload = await client()
    const { totalDocs } = await payload.count({ collection: 'qr-codes', overrideAccess: true })
    return totalDocs
  }

  return unstable_cache(run, ['code-count'], { revalidate: LISTINGS_TTL, tags: ['qr-codes'] })()
}

/** How many places the foot of a listing page offers. Three fills one row. */
const RELATED_COUNT = 3

/** A suggestion at the foot of a listing, with how far away it is when known. */
export type RelatedListing = ListingSummary & { nearby: NearbyPick }

/**
 * A few more places to look at, for the foot of a listing page.
 *
 * # Why this page in particular needs one
 *
 * Most readers arrive here from a printed QR code, which means they land on a
 * listing having never seen the site. Without somewhere to go next, the whole
 * visit is one page: they read it, and they leave. This is the only place the
 * directory gets offered to somebody who did not go looking for it.
 *
 * # Same kind of place, scored
 *
 * Same category is the strong signal: somebody reading about a hotel is
 * choosing a hotel. Among those, since 21 December 2026, each place is scored
 * on distance (or the same town or region), shared amenities, price level, a
 * photo and tier, with one place per brand and never the listing's own
 * branches. See lib/similar.
 *
 * It used to prefer the governorate only among the category's 24 best-ranked
 * places across the whole country. Once the catalogue spread past two
 * cities, that meant a Bekaa listing could be offered three places in
 * Beirut under the word "Nearby", because no Bekaa place made the top 24. The
 * whole category is ranked now, from a small cached index of where each place
 * is, and only the three chosen are loaded.
 *
 * Returns an empty list for a listing with no category rather than falling back
 * to anything at all. Three unrelated places under "More like this" is worse
 * than no section.
 */
export async function findRelatedListings({
  locale,
  listing,
}: {
  locale: Locale
  listing: Similar & { category?: string | null }
}): Promise<RelatedListing[]> {
  if (!listing.category) return []
  const picks = rankSimilar(listing, await categoryPlaces(listing.category), RELATED_COUNT)
  return loadPicks(picks, [listing.category], locale)
}

/**
 * Places of other kinds really near a listing (21 December 2026): somewhere to
 * eat and something to see near a hotel, a hotel near a restaurant, and so
 * on (lib/similar NEAR_HERE). Empty when nothing is near; never a filler.
 */
export async function findNearHere({
  locale,
  listing,
}: {
  locale: Locale
  listing: Similar & { category?: string | null }
}): Promise<RelatedListing[]> {
  const categories = listing.category ? (NEAR_HERE[listing.category] ?? []) : []
  if (categories.length === 0) return []
  const places = (await Promise.all(categories.map((category) => categoryPlaces(category)))).flat()
  const picks = rankNearHere(listing, places, RELATED_COUNT)
  return loadPicks(picks, categories, locale)
}

/** The cards for chosen places, in the order chosen. */
async function loadPicks(
  picks: NearbyPick[],
  categories: readonly string[],
  locale: Locale,
): Promise<RelatedListing[]> {
  if (picks.length === 0) return []

  /*
   * The documents. Most often they are among the categories' best-ranked,
   * which are cached already, so a page usually costs no query here; a pick
   * outside that pool is read on its own.
   */
  const pools = await Promise.all(categories.map((category) => categoryPool(category, locale)))
  const pooled = new Map(pools.flat().map((doc) => [doc.id, doc]))
  const missing = picks.filter((pick) => !pooled.has(pick.id)).map((pick) => pick.id)

  if (missing.length > 0) {
    const payload = await client()
    const docs = await findByIdsInOrder<ListingSummary>(payload, missing, {
      collection: 'businesses',
      locale: dataLocale(locale),
      depth: 1,
      overrideAccess: false,
      // A join field left out of `select` is not read.
      select: CARD_SELECT,
    })
    for (const doc of docs) pooled.set(doc.id, publicFields(doc, locale))
  }

  return picks.flatMap((pick) => {
    const doc = pooled.get(pick.id)
    return doc && !doc.seo?.noIndex && !isPreviewBusiness(doc) ? [{ ...doc, nearby: pick }] : []
  })
}

/**
 * Where every published place in a category is, in directory order.
 *
 * Only place, kind and visibility fields. Skip QR-only demos and hidden pages. One key per category, the same for
 * every language, so a build fills seven entries however many listings it
 * renders. Tagged `businesses`, so a pasted map link reaches its neighbours'
 * suggestions on the next revalidation.
 */
async function categoryPlaces(category: string): Promise<Similar[]> {
  const run = async () => {
    const payload = await client()
    const result = await findEvery<
      Pick<
        Business,
        | 'id'
        | 'slug'
        | 'name'
        | 'seo'
        | 'subcategories'
        | 'location'
        | 'townSlug'
        | 'region'
        | 'amenities'
        | 'heroImage'
        | 'tier'
        | 'brand'
      >
    >(payload, {
      collection: 'businesses',
      where: directoryWhere({}, category),
      depth: 0,
      sort: ['-tier', 'name'],
      overrideAccess: false,
      select: {
        slug: true,
        name: true,
        seo: { noIndex: true },
        subcategories: true,
        location: true,
        townSlug: true,
        region: true,
        // What lib/similar scores on.
        amenities: true,
        heroImage: true,
        tier: true,
        brand: true,
      },
    })
    return result.docs
      .map((doc) => publicFields(doc, 'en'))
      .filter((doc) => !isPreviewBusiness(doc) && !doc.seo?.noIndex && !hasUnverifiedKind(doc))
      .map((doc) => ({
        id: doc.id,
        subcategories: doc.subcategories,
        location: doc.location ?? null,
        // Nearby compares the website's town and region (lib/nearby).
        city: doc.townSlug ?? null,
        governorate: doc.region ?? null,
        amenities: doc.amenities ?? null,
        hasPhoto: doc.heroImage != null,
        tier: doc.tier ?? null,
        brand: idOf(doc.brand),
      }))
  }

  return unstable_cache(run, ['category-places', 'directory-kinds-v6', 'similar-v1', category], {
    revalidate: LISTINGS_TTL,
    tags: ['businesses'],
  })()
}

/**
 * How many of a category to hold in the pool the suggestions are drawn from.
 *
 * Big enough that excluding the listing being viewed, and preferring its
 * governorate, still leaves three worth showing. Small enough that the whole
 * thing is one page of results.
 */
const POOL_SIZE = 24

/**
 * The best-ranked listings in one category, cached per category and locale.
 *
 * # This exists because of what the first version cost at build time
 *
 * `findRelatedListings` used to run the query itself, with the slug in its cache
 * key. That is correct and it meant one uncached query per listing per locale:
 * 616 round trips to Frankfurt on every production build, on top of the 616 the
 * pages themselves make. It roughly doubled the database work a deploy does, and
 * it was mine.
 *
 * The realisation is that every listing in a category wants the same query. Only
 * the ordering afterwards differs, and that is done in memory. Seven categories
 * times two locales is fourteen distinct keys, whatever the catalogue grows to.
 *
 * # Fourteen keys is not fourteen queries, and the difference is worth knowing
 *
 * Measured by logging every real query through a build: ten listing pages
 * produced nine queries, not six. `unstable_cache` deduplicates by writing a
 * result and serving it to later callers, and Next renders pages across parallel
 * workers - so several can miss the same key before any of them has written it.
 * Two pages sharing a key sometimes collapse to one query and sometimes do not.
 *
 * That race is bounded by the number of workers, not by the number of pages. At
 * 308 listings each key is wanted by roughly a hundred pages, so all but the
 * first handful are served from cache. Tens of queries rather than 616, which is
 * the point - but do not expect exactly fourteen.
 *
 * # Why the self-exclusion moved out of the query
 *
 * `where: { slug: { not_equals: slug } }` is what forced the key to be
 * per-listing. Dropping it makes the query shareable, and the caller filters
 * itself out of the pool instead. The pool is larger than the old limit of
 * twelve to pay for the one row that is now spent on the listing itself.
 *
 * Tagged `businesses`, so a newly published listing appears in its neighbours'
 * suggestions on the same revalidation that puts it in the grid.
 */
async function categoryPool(category: string, locale: Locale): Promise<ListingSummary[]> {
  const run = async () => {
    const payload = await client()

    const result = await payload.find({
      collection: 'businesses',
      where: directoryWhere({}, category),
      locale: dataLocale(locale),
      depth: 1,
      ...CARD_READ,
      limit: POOL_SIZE,
      sort: ['-tier', 'name'],
      overrideAccess: false,
    })

    return result.docs.map((doc) => publicFields(doc, locale))
  }

  return unstable_cache(run, ['category-pool', DIRECTORY_COPY_VERSION, locale, category], {
    revalidate: LISTINGS_TTL,
    tags: ['businesses'],
  })()
}

/**
 * Every published slug, for the sitemap and for static generation.
 *
 * # This was missing 277 listings
 *
 * It read `limit: 1000, pagination: false`, which Payload truncates without
 * saying so - see lib/find-every. Production passed a thousand published
 * listings, so from then on the sitemap and `generateStaticParams` both carried
 * the first thousand and nothing after. Every listing past that point had a
 * printed code sending readers to it and no sitemap entry telling a search
 * engine it existed.
 *
 * Only `slug` is selected. It was reading whole documents to keep one field.
 *
 * # It throws rather than returning what it has
 *
 * Unlike the counts, there is no honest partial answer here: a sitemap missing
 * listings is precisely the bug this replaced, and nothing downstream could
 * tell. At build time the throw fails a deploy and the previous one stays live
 * - loud, and harmless to readers. The sitemap also rebuilds hourly at runtime,
 * where a throw leaves the last good sitemap in place; see app/sitemap.
 *
 * The ceiling also lines up with a real limit rather than an arbitrary one. A
 * sitemap file holds at most 50,000 URLs, so the day this throws is the day the
 * sitemap has to become an index of several files anyway.
 */
export async function findAllListingSlugs({
  indexableOnly = false,
}: { indexableOnly?: boolean } = {}) {
  const payload = await client()
  const result = await findEvery<Pick<Business, 'id' | 'slug' | 'name'>>(payload, {
    collection: 'businesses',
    // Static generation still includes hidden pages; only the sitemap opts in.
    ...(indexableOnly ? { where: { 'seo.noIndex': { not_equals: true } } } : {}),
    depth: 0,
    overrideAccess: false,
    select: { slug: true, ...(indexableOnly ? { name: true } : {}) },
  })

  if (!result.complete) {
    throw new Error(
      `findAllListingSlugs: stopped after ${FIND_EVERY_CEILING} listings. ` +
        'Split the sitemap into an index rather than raising the ceiling.',
    )
  }

  const docs = indexableOnly ? result.docs.filter((doc) => !isPreviewBusiness(doc)) : result.docs
  return docs.map((doc) => doc.slug).filter((slug): slug is string => Boolean(slug))
}

/** A relation's id, whether it arrived as an id or a document. */
function idOf(value: number | { id: number } | null | undefined): number | null {
  if (value == null) return null
  return typeof value === 'number' ? value : value.id
}
