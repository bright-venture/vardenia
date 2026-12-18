import { checkPageRange, collectionPage } from '../../../../lib/collection-page'
import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hiddenPages, notFoundIfHidden, type HideablePage } from '../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import {
  SECTION_PATHS,
  TAXONOMY,
  categoryTakesBookings,
  isBookableSubcategory,
  sectionForPath,
  type SiteSection,
  type SubCategory,
  isComingSoonCategory,
} from '@vardenia/core'
import { DEFAULT_LOCALE, LOCALES, isLocale, type Locale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../lib/seo'
import { Link } from '../../../../i18n/routing'
import { ComingSoonNotice, DesktopOpeningNotice } from '../../../../components/ComingSoonNotice'
import {
  countByCity,
  countByGovernorate,
  countBySubcategory,
  findListings,
} from '../../../../lib/listings'
import { PageHero } from '../../../../components/editorial/PageHero'
import { sectionName, sectionSummary, cityLabel } from '../../../../lib/labels'
import { sectionSeoCopy } from '../../../../lib/section-seo'
import { ListingGrid } from '../../../../components/ListingGrid'
import { SubcategoryTiles } from '../../../../components/SubcategoryTiles'
import { LINK } from '../../../../components/formStyles'
import {
  ListingFilters,
  anyFilterApplied,
  filterHref,
  parseFilterState,
  type RawFilterParams,
} from '../../../../components/ListingFilters'
import { Pagination } from '../../../../components/Pagination'
import { TripBar } from '../../../../components/TripBar'
import { tripVerdicts } from '../../../../lib/trip-availability'

/**
 * One of the seven sections: /stay, /eat-and-drink, /weddings and so on.
 *
 * # Why these exist at all
 *
 * The site used to reach categories only through `/directory?category=...`. That
 * worked, but it meant the navigation and the database spoke different
 * languages, and three categories that can be sold to today - weddings,
 * lifestyle and healthcare - had no place in the navigation at all. A wedding
 * venue could have been given a printed code pointing at a section that did not
 * exist. See packages/core/src/sections.
 *
 * # Why a dynamic segment at the top level
 *
 * `/stay` reads better than `/directory/stay` and is what would be printed in a
 * magazine. The cost is that this route sees every unmatched single-segment
 * path on the site, so an unknown one has to 404 explicitly - otherwise every
 * typo would render an empty listing page rather than a not-found. Static routes
 * take priority in Next, so `/account` and `/magazine` are never reached here.
 *
 * # Subcategories are filters
 *
 * All fifty-one of them, across one template. Hospitality alone has eight; if
 * each were a page this file would be a directory of near-identical files and
 * the design work would multiply by the same factor.
 */

/**
 * Rendered per request, declared rather than inferred.
 *
 * Reading `searchParams` already makes this page dynamic, but Next decides that
 * at build time from what the render touched. If an admin has the page hidden
 * when the site is built, `notFoundIfHidden` stops the render before
 * `searchParams` is read, Next files the page as static, and unhiding it later
 * fails every request with DYNAMIC_SERVER_USAGE (a 500). That happened to
 * /magazine/articles on 16 November 2026. Saying so here makes the build's
 * answer the same whether the page was hidden or not.
 */
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ pageNumber?: string; locale: string; section: string }>
  searchParams: Promise<RawFilterParams & { page?: string | string[]; show?: string }>
}

/** Seven sections in two languages, all prerendered at build time. */
export function generateStaticParams() {
  // Not Weddings: its own page, a request form (weddings/page.tsx, 14 December 2026).
  return LOCALES.flatMap((locale) =>
    SECTION_PATHS.filter((section) => section !== 'weddings').map((section) => ({
      locale,
      section,
    })),
  )
}

const nameFor = (section: SiteSection, locale: string) =>
  sectionName(section, isLocale(locale) ? locale : DEFAULT_LOCALE)

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, section: path, pageNumber } = await params
  const section = sectionForPath(path)
  if (!section) return {}

  const resolvedLocale = isLocale(locale) ? locale : DEFAULT_LOCALE
  return buildMetadata({
    seo: { noIndex: isComingSoonCategory(section.category) },
    ...sectionSeoCopy(section, resolvedLocale),
    path: collectionPage(`/${section.path}`, pageNumber, await searchParams).path,
    locale: resolvedLocale,
  })
}

export default async function SectionPage({ params, searchParams }: Props) {
  const { locale, section: path, pageNumber } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  // The 404 that stops this route swallowing every mistyped URL on the site.
  const section = sectionForPath(path)
  if (!section) notFound()
  // An admin can hide a section (Settings, Pages). This route has no
  // loading.tsx, for the reason magazine/articles/page.tsx gives: one would send
  // the 200 before this check could make it a 404. The results keep their own
  // skeleton, inside the page.
  await notFoundIfHidden(section.path as HideablePage)

  const t = await getTranslations('directory')
  // Weddings and Getting Around are not open yet (core COMING_SOON_CATEGORIES,
  // 25 November 2026): the heading stays, a Coming soon notice replaces the
  // listings, and the listings themselves are not public (access/index).
  const comingSoon = isComingSoonCategory(section.category)

  const englishDining = locale === 'en' && section.category === 'food-and-beverage'
  const inJbeil = englishDining && parseFilterState(await searchParams, []).city === 'jbeil'

  const collection = collectionPage(`/${section.path}`, pageNumber, await searchParams)
  if (pageNumber && (comingSoon || section.path === 'weddings')) notFound()
  const results = (
    <SectionResults
      locale={locale}
      page={collection.page}
      section={section}
      searchParams={searchParams}
    />
  )

  return (
    <main className="vd-category-page" data-section={section.path}>
      <PublicPageSchema
        locale={locale}
        path={collection.path}
        name={nameFor(section, locale)}
        description={sectionSummary(section, locale)}
        type="CollectionPage"
      />
      <PageHero
        title={inJbeil ? 'Eat & Drink in Jbeil' : nameFor(section, locale)}
        intro={
          inJbeil
            ? 'Planning a meal around Byblos? This view covers the whole Jbeil district, from the old town to villages inland.'
            : sectionSummary(section, locale)
        }
        body={
          inJbeil
            ? 'Check the address before setting out from the harbour. A place listed in Jbeil may be outside walking distance of the souk.'
            : t(`sectionIntro.${section.path}` as 'sectionIntro.stay')
        }
        locale={locale}
        photo={
          path === 'stay' ||
          path === 'eat-and-drink' ||
          path === 'weddings' ||
          path === 'lifestyle' ||
          path === 'getting-around'
            ? path
            : undefined
        }
        place={
          (
            {
              stay: 1,
              'eat-and-drink': 0,
              experiences: 3,
              weddings: 5,
              lifestyle: 2,
              'getting-around': 4,
              // Their own pictures, not Byblos (marketing team, 3 Dec 2026): the
              // default had Services and Other repeating the Byblos guide's photo.
              services: 5,
              other: 6,
            } as Record<string, number>
          )[path] ?? 0
        }
      >
        {/* The "What kind of place ↓" jump button was removed (designer, 29 Nov
            2026): the results start right below anyway. */}
        {comingSoon && locale === 'en' ? <DesktopOpeningNotice body="sectionBody" /> : null}
      </PageHero>
      {comingSoon ? (
        <ComingSoonNotice body="sectionBody" />
      ) : (
        <div className="vd-category-results" id="section-results">
          {/* Send public results in the initial HTML. Only filtered first pages need a loading state. */}
          {!collection.filtered || collection.page > 1 ? (
            results
          ) : (
            <Suspense fallback={<SectionSkeleton />}>{results}</Suspense>
          )}
        </div>
      )}
    </main>
  )
}

async function SectionResults({
  locale,
  section,
  page,
  searchParams,
}: {
  locale: Locale
  section: SiteSection
  page: number
  searchParams: Props['searchParams']
}) {
  const hidden = await hiddenPages()
  const more = await getTranslations('comingSoon')
  const raw = await searchParams
  const t = await getTranslations('directory')

  // Widened from the literal type, because the tiles and the check below both
  // ask about `retired`, which TAXONOMY's `as const` only declares on the
  // entries that actually carry it.
  const children: readonly SubCategory[] =
    TAXONOMY.find((entry) => entry.slug === section.category)?.children ?? []

  // Validated in one shared place, so this page and the directory reject the
  // same things. See parseFilterState.
  const state = parseFilterState(raw, children)

  /**
   * No separate first screen of kinds of place any more (18 November 2026):
   * the section opens on its listings, with the kinds as filter tabs above
   * them (SubcategoryTiles). An old `?show=all` link still lands here.
   */

  /**
   * Counts feed the filter chips, and the grid needs its page. In parallel, so a
   * second Frankfurt round trip does not sit in front of the render. The tile
   * counts are only fetched when the tiles are actually being drawn.
   */
  const [counts, result, subcategoryCounts, cityCounts] = await Promise.all([
    countByGovernorate({ category: section.category, subcategory: state.subcategory }),
    findListings({ locale, category: section.category, ...state, page }),
    countBySubcategory({ category: section.category }),
    countByCity({ category: section.category, subcategory: state.subcategory }),
  ])
  checkPageRange(page, result.totalPages)

  const englishDining = locale === 'en' && section.category === 'food-and-beverage'
  const jbeilOnly =
    englishDining &&
    state.city === 'jbeil' &&
    !anyFilterApplied({ ...state, governorate: undefined, city: undefined })
  // These tab totals are nationwide, so omit them when a dining search is narrowed.
  const omitDiningTotals = englishDining && anyFilterApplied({ ...state, subcategory: undefined })
  // The single featured place above the results ("Em Sherif · Set-menu…") was
  // removed (designer, 29 Nov 2026): the grid already shows it.
  const base = `/${section.path}`

  const total = result?.totalDocs ?? 0

  // See the directory: only with plans set, and only for bookable places.
  const verdicts = await tripVerdicts(result?.docs ?? [], state.trip ?? null)

  // Listings in the whole section, for the All tab.
  const sectionTotal = subcategoryCounts
    ? Object.values(subcategoryCounts).reduce((sum, n) => sum + n, 0)
    : null

  const emptyCategory =
    locale === 'en' &&
    (section.path === 'lifestyle' || section.path === 'weddings') &&
    !state.trip &&
    !anyFilterApplied(state) &&
    result?.totalDocs === 0

  return (
    <>
      {emptyCategory && (
        <section className="vd-weddings-empty" aria-labelledby="category-empty-title">
          <h2 id="category-empty-title">
            {section.path === 'weddings' ? 'Wedding planners' : 'Lifestyle listings'}
          </h2>
          <p>
            {section.path === 'weddings'
              ? 'No wedding planners are listed yet.'
              : t('emptySection')}
          </p>
          {!hidden.includes('directory') && (
            <Link className="vd-text-link" href="/directory">
              Explore the directory <span aria-hidden>↗</span>
            </Link>
          )}
          {/* Somewhere to go in the meantime (designer, 29 Nov 2026). */}
          <nav className="vd-empty-suggestions" aria-label="In the meantime">
            <h3>In the meantime</h3>
            <ul>
              <li>
                <Link href="/experiences?filter=historic-sites">
                  <strong>Historic sites</strong>
                  <span>Castles, temples and old souks</span>
                </Link>
              </li>
              <li>
                <Link href="/experiences?filter=guided-tours">
                  <strong>Guided tours</strong>
                  <span>See it with someone who knows it</span>
                </Link>
              </li>
              <li>
                <Link href="/eat-and-drink">
                  <strong>Eat &amp; Drink</strong>
                  <span>Restaurants, cafes, pools and nightlife</span>
                </Link>
              </li>
            </ul>
          </nav>
        </section>
      )}
      <div className={emptyCategory ? 'vd-weddings-standard' : 'contents'}>
        {/* Only where something here can be booked. Lifestyle, and Cafes, Pools,
            Nightlife, Festivals and Historic Sites, are listed and advertised but
            never booked, so asking for a date there promises an answer nobody can
            give. See bookable in core/taxonomy. */}
        {(
          state.subcategory
            ? isBookableSubcategory(state.subcategory)
            : categoryTakesBookings(section.category)
        ) ? (
          <TripBar base={base} state={state} locale={locale} section={section.path} />
        ) : null}

        <ListingFilters
          base={base}
          state={state}
          locale={locale}
          counts={counts}
          cityCounts={cityCounts}
        />

        {/* Order (designer, 29 Nov 2026): dates, then districts and Filters,
            then the kinds of place as a compact sort bar, then the grid. */}
        {/* The kinds of place, as filter tabs above the listings. */}
        <SubcategoryTiles
          base={base}
          state={state}
          subcategories={children}
          counts={omitDiningTotals ? null : subcategoryCounts}
          total={omitDiningTotals ? null : sectionTotal}
          locale={locale}
        />

        {/*
          The result count. It used to share this row with a List/Map toggle; the
          map was removed before launch because no listing carries coordinates.
        */}
        <div className="mt-3">
          {/* Hidden at zero: the empty state below says the same sentence. */}
          {total > 0 ? (
            <p className="text-ink-500 font-mono text-sm tabular-nums">
              {t('resultCount', { count: total })}
            </p>
          ) : null}
        </div>

        <ListingGrid
          listings={result?.docs ?? []}
          townFilter={state.city ? cityLabel(state.city, locale) : null}
          locale={locale}
          // A section page is a results page: the grid starts near the top.
          eager
          trip={state.trip}
          verdicts={verdicts}
          empty={
            jbeilOnly && total === 0
              ? 'No Eat & Drink listings in Jbeil yet'
              : t('resultCount', { count: 0 })
          }
          // Says which way out exists, rather than restating the problem. See
          // ui/EmptyState: the title is what happened, the body is what to do.
          emptyBody={
            jbeilOnly && total === 0
              ? 'Browse the Lebanon directory for places to eat and drink in other regions.'
              : anyFilterApplied(state)
                ? t('emptyFiltered')
                : t('emptySection')
          }
          emptyAction={
            anyFilterApplied(state) ? (
              <Link
                href={filterHref(base, { amenities: [], trip: state.trip }, {})}
                prefetch={false}
                rel="nofollow"
                className={LINK}
              >
                {jbeilOnly ? 'Browse Eat & Drink across Lebanon' : t('clearFilters')}
              </Link>
            ) : !hidden.includes('directory') ? (
              <Link href="/directory" className="vd-text-link">
                {more('explore')}
              </Link>
            ) : null
          }
        />

        <Pagination
          className="mt-12"
          page={result?.page ?? 1}
          totalPages={result?.totalPages ?? 1}
          base={filterHref(base, state, {})}
        />
      </div>
    </>
  )
}

/** Roughly the shape of the real grid, so the page does not jump. */
function SectionSkeleton() {
  return (
    <div aria-hidden className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <div key={n} className="bg-surface-sunken h-64 animate-pulse" />
      ))}
    </div>
  )
}
