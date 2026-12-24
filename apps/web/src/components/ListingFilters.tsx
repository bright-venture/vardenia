import { getTranslations } from 'next-intl/server'
import { AMENITIES, AMENITY_SLUGS, filterAmenitiesFor } from '@vardenia/core/attributes'
import { WEBSITE_REGIONS, readWebsiteRegion } from '@vardenia/core/website-location'
import type { Locale } from '@vardenia/i18n'
import { cityLabel, subcategoryLabel, amenityLabel, websiteRegionLabel } from '../lib/labels'
import type { TownCount } from '../lib/listings'
import { Link } from '../i18n/routing'
import { beirutDate } from '../lib/beirut'
import { parseTrip, tripParams, type Trip } from '../lib/trip'
import { FilterChip } from './FilterChip'
import { FilterSheet } from './FilterSheet'

/**
 * Every way to narrow a list of places.
 *
 * # One row, a button, and a list of what is applied
 *
 * There are twenty-nine filters across five facets. Laid out as rows of chips
 * they wrapped to four lines on a laptop and six on a phone, which pushed the
 * listings off the screen on the one page whose whole job is to show listings.
 *
 * So there are three things here now:
 *
 * 1. Region, as chips for the places that actually have listings. Eight chips
 *    of which six read "0" is a row of dead ends, and it overflowed the bar;
 *    the full list, with the same counts, is the first group in the sheet.
 * 2. A Filters button carrying a count, which opens the sheet holding the other
 *    four facets. See FilterSheet.
 * 3. The applied filters, as chips that remove themselves.
 *
 * The third is not decoration. Once four facets live behind a button, a reader
 * can no longer see what is narrowing their results by looking at the page, and
 * "why are there only two hotels" stops being answerable without opening the
 * modal. Each one is a link, so removing a filter is a tap rather than a round
 * trip through the sheet.
 *
 * # Every applied filter is still a URL
 *
 * The sheet holds pending state while it is open and navigates once, on apply.
 * Nothing is kept in React that outlives it. Every combination is still a real
 * URL that can be shared, bookmarked, indexed and printed beside a QR code,
 * which is the constraint the whole directory is built around.
 *
 * The chips outside the sheet are plain links and keep working with no
 * JavaScript; the sheet does not, which is a degradation rather than a break.
 *
 * # Towns appear only once a region is chosen
 *
 * Since 18 December 2026 the regions are Lebanon's nine governorates and the
 * towns are Google's, from the listings' pins (core website-location), not the
 * magazine's. Shown all at once the towns are noise; shown under their region
 * they are the natural next question after "Mount Lebanon".
 *
 * # Wheelchair access is first, not alphabetical
 *
 * Somebody filtering for step-free access is not browsing sixteen options. It
 * is the only one that matters to them and it should not be seventh.
 */

export interface FilterState {
  subcategory?: string
  governorate?: string
  city?: string
  amenities: string[]
  /** Show only places open right now, in Beirut time. Evaluated live, not cached. */
  openNow?: boolean
  /**
   * 'book': only places that take bookings through Vardenia. 'walk-in': only
   * places that do not (Restaurants only). Absent: both.
   */
  bookable?: 'book' | 'walk-in'
  /**
   * The guest's plans, carried rather than filtering: they decide what each
   * card says, not which cards appear. See lib/trip.
   */
  trip?: Trip | null
}

/**
 * Whether anything is narrowing the list at all.
 *
 * Exported because the pages need it to decide what an empty result means. With
 * a filter applied, an empty page is something the reader can undo; with none,
 * it is a gap in the directory and offering "clear filters" would be nonsense.
 */
export function anyFilterApplied(state: FilterState): boolean {
  return (
    Boolean(state.subcategory) ||
    Boolean(state.governorate) ||
    Boolean(state.city) ||
    state.amenities.length > 0 ||
    Boolean(state.openNow) ||
    Boolean(state.bookable)
  )
}

/**
 * The href for the same view with one facet changed.
 *
 * Built in a fixed order rather than by mutating what arrived, so two routes to
 * the same view produce the same string. Different orderings would be different
 * cache entries, and to a search engine two pages with identical content.
 */
export function filterHref(base: string, state: FilterState, change: Partial<FilterState>): string {
  const next = { ...state, ...change }

  // Walk-in only means something for Restaurants alone; leaving them drops it.
  if (next.bookable === 'walk-in' && next.subcategory !== RESTAURANTS) next.bookable = undefined

  // Choosing a different governorate cannot keep the old city: it belongs to
  // somewhere else, and the pair would return nothing while looking deliberate.
  if ('governorate' in change && change.governorate !== state.governorate) {
    next.city = undefined
  }

  const params = new URLSearchParams()
  if (next.subcategory) params.set('filter', next.subcategory)
  if (next.governorate) params.set('where', next.governorate)
  if (next.city) params.set('city', next.city)
  if (next.amenities.length > 0) params.set('has', [...next.amenities].sort().join(','))
  if (next.openNow) params.set('open', '1')
  // 'book' keeps the old `book=1` so saved links and cache keys do not change.
  if (next.bookable === 'book') params.set('book', '1')
  if (next.bookable === 'walk-in') params.set('book', 'walk-in')
  // Last, so the filters read first in an address somebody is looking at.
  for (const [key, value] of tripParams(next.trip)) params.set(key, value)

  /**
   * `toString` escapes the comma to `%2C`. It is correct and it is ugly, and
   * these URLs are meant to be read, shared and occasionally printed next to a
   * QR code. A comma is a legal sub-delimiter in a query string, so it is put
   * back - the escaping buys nothing here and costs legibility.
   */
  // The colon in a time ("20:00") likewise: legal in a query, and a plan
  // should read like one.
  const query = params.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')
  return query ? `${base}?${query}` : base
}

/** The query string as it arrives, before anything has been checked. */
export interface RawFilterParams {
  filter?: string
  where?: string
  city?: string
  /** An old price filter link: read and ignored, listings show no prices. */
  price?: string
  has?: string
  open?: string
  book?: string
  /** Also read: ?bookable=book|walk-in|1. */
  bookable?: string
  date?: string
  time?: string
  nights?: string
  party?: string
  rooms?: string
  children?: string
  breakfast?: string
  cancel?: string
  view?: string
  /** The old area filter (18 to 24 November 2026), read as a city. */
  area?: string
  /** The city filter's name until 26 November 2026 (?district=jounieh). */
  district?: string
}

/**
 * The query string, reduced to what is actually recognised.
 *
 * Shared by the section pages and the directory so both reject the same things.
 * Anything unrecognised is dropped rather than passed to the database, for two
 * reasons - and the second is the one that bites:
 *
 * - a value that cannot match renders an empty page that looks like a real
 *   answer, so `/stay?filter=photographers` would read as "we have no hotels";
 * - every crafted value would otherwise be its own cache key, which is a cheap
 *   way for anybody to fill the cache with entries nobody will ask for twice.
 *
 * A city is only kept if it belongs to the chosen governorate, so the pair
 * can never contradict itself.
 */
/** The kind of place that has the walk-in choice. */
const RESTAURANTS = 'restaurants'

/**
 * `1` (the old link) and `book` mean book online; `walk-in` is honoured on
 * Restaurants only. Anything else is no choice, so a crafted query cannot
 * invent a cache key.
 */
function parseBookable(value: string | undefined, subcategory?: string): FilterState['bookable'] {
  if (value === '1' || value === 'book') return 'book'
  if (value === 'walk-in' && subcategory === RESTAURANTS) return 'walk-in'
  return undefined
}

export function parseFilterState(
  raw: RawFilterParams,
  subcategories: readonly { slug: string }[],
): FilterState {
  // A website region, or an old magazine one from a shared link (?where=matn
  // is Mount Lebanon now).
  const governorate = readWebsiteRegion(raw.where)
  const subcategory = subcategories.some((c) => c.slug === raw.filter) ? raw.filter : undefined

  return {
    subcategory,
    governorate,
    // Older links still work: ?district=jounieh (the name until 26 November
    // 2026), and ?area=jounieh from the time of the Areas list when that place
    // is now a city.
    // A town is Google's, so any town slug is read, but only within a region:
    // without one the pair could not be shown. A view with a town is never
    // cached (lib/listings), so a crafted slug costs one empty read, no entry.
    city: governorate
      ? [raw.city, raw.district, raw.area].find(
          (slug): slug is string => typeof slug === 'string' && TOWN_SLUG.test(slug),
        )
      : undefined,
    amenities: (raw.has ?? '')
      .split(',')
      .filter((slug) => AMENITY_SLUGS.includes(slug))
      .sort(),
    // Only the exact value the toggle sets, so a crafted query cannot invent a
    // new cache key or an ambiguous "on".
    openNow: raw.open === '1',
    bookable: parseBookable(raw.book ?? raw.bookable, subcategory),
    // Against today in Beirut, so a stale shared link with last week's date
    // shows the plain directory rather than every place "not bookable then".
    trip: parseTrip(raw, beirutDate(new Date())),
  }
}

/** A town slug as core townSlugOf makes them. */
const TOWN_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Adding an amenity if it is off, removing it if it is on. */
const toggled = (list: string[], slug: string) =>
  list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug]

/**
 * Wheelchair access first, then the rest in their stored order.
 *
 * Sorted here rather than in the shared list, because that list defines a
 * Postgres enum and reordering it rewrites the type on four tables for what is
 * purely a display decision. Somebody filtering for step-free access is not
 * browsing sixteen options - it is the only one that matters to them, and it
 * should not be seventh.
 */
const FIRST = 'accessible'

/**
 * The features the Filters sheet offers (21 December 2026): those of the
 * chosen kind of place, else of every kind in the section, as the partner
 * form offers them (core amenitiesFor). So Experiences offers no valet parking
 * and Historic sites no alcohol, and a gym's lockers are there for gyms. The
 * whole directory, with no kind, keeps the sixteen every kind shares. A
 * feature already applied stays, so it can be turned off.
 */
export function sheetAmenities(
  kinds: readonly string[],
  subcategory: string | undefined,
  applied: readonly string[] = [],
) {
  const offered = new Set([...filterAmenitiesFor(subcategory ? [subcategory] : kinds), ...applied])
  const shown = AMENITIES.filter((a) => offered.has(a.slug))
  return [...shown.filter((a) => a.slug === FIRST), ...shown.filter((a) => a.slug !== FIRST)]
}

/** Keep an applied region visible even when it falls beyond the compact row's cap. */
export function inlineRegions(counts: Record<string, number> | undefined, selected?: string) {
  if (!counts) return WEBSITE_REGIONS
  const chosen = WEBSITE_REGIONS.find((region) => region.slug === selected)
  const others = WEBSITE_REGIONS.filter(
    (region) => region !== chosen && (counts[region.slug] ?? 0) > 0,
  ).slice(0, chosen ? 4 : 5)
  return WEBSITE_REGIONS.filter((region) => region === chosen || others.includes(region))
}

/** A town's name from the counted towns, else our city name, else the slug. */
export function townFilterLabel(
  slug: string,
  towns: TownCount[] | undefined,
  locale: Locale,
): string {
  const found = towns?.find((town) => town.slug === slug)
  if (found) return locale === 'ar' && found.ar ? found.ar : found.en
  return cityLabel(slug, locale)
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label={label}>
      {children}
    </nav>
  )
}

export async function ListingFilters({
  base,
  state,
  locale,
  counts,
  towns,
  kinds = [],
  showBookable = false,
}: {
  base: string
  state: FilterState
  locale: Locale
  /**
   * Listings per governorate in this section, or undefined if not computed.
   *
   * Optional so a caller that has no cheap way to produce them renders the row
   * exactly as before rather than showing eight zeroes. See
   * lib/listings.countByGovernorate for what the numbers mean.
   */
  counts?: Record<string, number>
  /** The towns with listings, per region, passed to the Filters sheet. */
  towns?: TownCount[]
  /** The section's kinds of place, for the features the sheet offers. */
  kinds?: readonly string[]
  /**
   * The "Online booking only" chip, on the whole directory (18 November
   * 2026): many places there take no bookings. Not on Stay, where hotels and
   * guesthouses will all take them.
   */
  showBookable?: boolean
}) {
  const t = await getTranslations()
  const href = (change: Partial<FilterState>) => filterHref(base, state, change)

  /**
   * Which regions get a chip in the bar.
   *
   * Not all eight. Eight chips of which six read "0" is a row of dead ends that
   * happened to overflow the page, and widening them with counts is what pushed
   * the Filters button off the right edge. Showing the regions that have
   * something in them is both shorter and more useful - it is the difference
   * between a menu and a list of everywhere in Lebanon.
   *
   * The one currently chosen is always kept even at zero, or selecting an empty
   * region would make its own chip disappear and the bar would look like it had
   * ignored the tap.
   *
   * Capped so a full directory cannot overflow the row again. Canonical order
   * rather than by size, so a region does not move because a listing was
   * published somewhere else.
   *
   * Everything omitted is in the sheet's Region group, complete and with the
   * same counts. Nothing is unreachable, and every governorate URL still
   * resolves whether or not it has a chip.
   */
  // The region chips left the bar (designer, 29 Nov 2026): regions are
  // chosen in the Filters sheet, and a chosen one shows as an applied chip.

  const narrowed = state.amenities.length > 0 || Boolean(state.city)

  const anyFilter =
    Boolean(state.subcategory) ||
    Boolean(state.governorate) ||
    narrowed ||
    Boolean(state.openNow) ||
    Boolean(state.bookable)

  /*
   * `mb-8` matching the `mt-8` above it, so the bar is a band with air on both
   * sides rather than a strip glued to the top of the grid.
   *
   * It belongs here rather than on ListingGrid: the grid is also used on the
   * home page and in search results, where it follows a heading and already has
   * its own spacing. Putting the margin on the filters gives the gap to exactly
   * the two pages that need it.
   */
  return (
    // One row across the page (designer, 29 Nov 2026): what is applied on the
    // left, wrapping only when there are too many to fit; Open now and Filters
    // on the right. Regions live in the Filters sheet.
    <div className="vd-filter-bar mb-8 mt-6 flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {state.governorate || narrowed || state.subcategory ? (
          <Row label={t('directory.appliedFilters')}>
            {state.subcategory ? (
              <FilterChip href={href({ subcategory: undefined })} active>
                {subcategoryLabel(state.subcategory, locale)}
                <Cross />
              </FilterChip>
            ) : null}

            {state.governorate ? (
              <FilterChip href={href({ governorate: undefined })} active>
                {websiteRegionLabel(state.governorate, locale)}
                <Cross />
              </FilterChip>
            ) : null}

            {state.city ? (
              <FilterChip href={href({ city: undefined })} active>
                {townFilterLabel(state.city, towns, locale)}
                <Cross />
              </FilterChip>
            ) : null}

            {state.amenities.map((slug) => (
              <FilterChip
                key={slug}
                href={href({ amenities: toggled(state.amenities, slug) })}
                active
              >
                {amenityLabel(slug, locale)}
                <Cross />
              </FilterChip>
            ))}
          </Row>
        ) : null}

        {/* One link back to the unfiltered section. `Link` from i18n/routing,
            not a bare anchor, so an Arabic reader stays on /ar. */}
        {anyFilter ? (
          <Link
            href={filterHref(base, { amenities: [], trip: state.trip }, {})}
            prefetch={false}
            rel="nofollow"
            className="text-gold-700 hover:text-ink-900 ms-1 text-sm underline underline-offset-4"
          >
            {t('filters.clearFilters')}
          </Link>
        ) : null}
      </div>

      <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        {/*
          Open now, kept out of the sheet on purpose: the one filter whose answer
          changes through the day, and the one a reader on a street reaches for.
        */}
        <FilterChip href={href({ openNow: !state.openNow })} active={Boolean(state.openNow)}>
          {t('directory.openNow')}
        </FilterChip>

        {showBookable ? (
          <FilterChip
            href={href({ bookable: state.bookable === 'book' ? undefined : 'book' })}
            active={state.bookable === 'book'}
          >
            {t('directory.trip.onlineOnly')}
          </FilterChip>
        ) : null}

        {/* Restaurants only: the two ways to eat there. Tapping the active one
            clears it. */}
        {state.subcategory === RESTAURANTS
          ? (['book', 'walk-in'] as const).map((choice) => (
              <FilterChip
                key={choice}
                href={href({ bookable: state.bookable === choice ? undefined : choice })}
                active={state.bookable === choice}
              >
                {t(choice === 'book' ? 'directory.bookOnline' : 'directory.walkInOnly')}
              </FilterChip>
            ))
          : null}

        {/* Region, city and the amenities live in here. */}
        <FilterSheet
          base={base}
          state={state}
          locale={locale}
          counts={counts}
          towns={towns}
          amenities={sheetAmenities(kinds, state.subcategory, state.amenities).map((a) => a.slug)}
        />
      </div>
    </div>
  )
}

/**
 * The small cross on an applied-filter chip.
 *
 * Decorative: the chip is already a link whose text names the filter, and
 * announcing "times" after it would add nothing. What it does is make the chip
 * read as removable rather than as a label.
 */
function Cross() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="ms-1.5 inline-block size-3 align-[-1px]"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}
