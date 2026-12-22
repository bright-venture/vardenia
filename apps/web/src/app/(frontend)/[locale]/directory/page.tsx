import { directoryListSchema } from '../../../../lib/structured-data'
import { JsonLd } from '../../../../components/JsonLd'
import { checkPageRange, collectionPage } from '../../../../lib/collection-page'
import { publicPageCopy } from '../../../../lib/public-page-copy'
import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import { Suspense } from 'react'
import { ResultsSkeleton } from '../../../../components/ResultsSkeleton'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isHrefHidden, notFoundIfHidden, type HideablePage } from '../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { EVENT_STAFF_SECTION, SECTIONS } from '@vardenia/core'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../lib/seo'
import { Link } from '../../../../i18n/routing'
import { countByGovernorate, countTowns, findListings } from '../../../../lib/listings'
import { sectionName } from '../../../../lib/labels'
import { townFilterLabel } from '../../../../components/ListingFilters'
import { ListingGrid } from '../../../../components/ListingGrid'
import { LINK } from '../../../../components/formStyles'
import { SearchForm } from '../../../../components/SearchForm'
import { DirectoryCategories } from '../../../../components/DirectoryCategories'
import { FilterChip } from '../../../../components/FilterChip'
import { Pagination } from '../../../../components/Pagination'
import { EditorialIntro } from '../../../../components/journey/EditorialIntro'
import { tripVerdicts } from '../../../../lib/trip-availability'
import { tripParams } from '../../../../lib/trip'
import {
  ListingFilters,
  anyFilterApplied,
  filterHref,
  parseFilterState,
  type RawFilterParams,
} from '../../../../components/ListingFilters'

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
  params: Promise<{ pageNumber?: string; locale: string }>
  searchParams: Promise<RawFilterParams & { category?: string; page?: string | string[] }>
}

async function directoryCopy(locale: Locale, collection: ReturnType<typeof collectionPage>) {
  const t = await getTranslations({ locale })
  const title = locale === 'en' ? publicPageCopy['/directory'].title : t('directory.title')
  const description =
    locale === 'en' ? publicPageCopy['/directory'].description : t('directory.metaDescription')
  if (collection.filtered || collection.page === 1) return { title, description }
  const page = collection.page
  const label = locale === 'ar' ? `الصفحة ${page}` : locale === 'en' ? `Page ${page}` : String(page)
  return { title: `${title} · ${label}`, description: `${label} · ${description}` }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, pageNumber } = await params
  const language = isLocale(locale) ? locale : DEFAULT_LOCALE
  const collection = collectionPage('/directory', pageNumber, await searchParams)
  return buildMetadata({
    seo: undefined,
    ...(await directoryCopy(language, collection)),
    path: collection.path,
    locale: language,
  })
}

export default async function DirectoryPage({ params, searchParams }: Props) {
  const { locale, pageNumber } = await params
  if (!isLocale(locale)) notFound()
  // An admin can hide the directory (Settings, Pages); its listings stay up.
  const hidden = await notFoundIfHidden('directory')
  setRequestLocale(locale)

  const collection = collectionPage('/directory', pageNumber, await searchParams)
  const copy = await directoryCopy(locale, collection)
  const results = (
    <DirectoryResults
      locale={locale}
      listPath={collection.filtered ? undefined : collection.path}
      page={collection.page}
      hidden={hidden}
      searchParams={searchParams}
    />
  )

  return (
    <main className="vd-directory mx-auto max-w-6xl px-6 py-16">
      <PublicPageSchema
        locale={locale}
        path={collection.path}
        name={copy.title}
        description={copy.description}
        type="CollectionPage"
      />
      <EditorialIntro locale={locale}>
        <div className="mt-5 max-w-md">
          <SearchForm locale={locale} compact />
        </div>
      </EditorialIntro>

      {/* Send public results in the initial HTML. Only filtered first pages need a loading state. */}
      {!collection.filtered || collection.page > 1 ? (
        results
      ) : (
        <Suspense fallback={<ResultsSkeleton />}>{results}</Suspense>
      )}
    </main>
  )
}

/**
 * The part that actually needs the query string, and therefore the database.
 *
 * The category chips live here rather than in the shell because which one is
 * highlighted depends on the query string too. Rendering them statically would
 * mean showing every chip unselected for a moment and then correcting it.
 */
async function DirectoryResults({
  locale,
  hidden,
  listPath,
  page,
  searchParams,
}: {
  locale: Locale
  hidden: readonly HideablePage[]
  listPath?: string
  page: number
  searchParams: Props['searchParams']
}) {
  /**
   * `?category=` is handled in middleware, not here.
   *
   * It predates the section pages and has to keep working, but redirecting from
   * this component sends a 200 and then corrects itself in the browser: this
   * runs inside the Suspense boundary, so the response has already started and
   * the status can no longer change. A crawler sees the shell of a page that no
   * longer exists. Middleware answers with a real 308 before any of this runs.
   */
  const raw = await searchParams
  const t = await getTranslations('directory')

  /**
   * No subcategory here, so an empty list is passed and that row is dropped.
   *
   * A subcategory only means something inside a category: "boutique hotels" and
   * "florists" are not alternatives on a list that holds both. Where, price and
   * features are the same question whatever the listing is, so they carry over
   * unchanged.
   */
  const state = parseFilterState(raw, [])

  const [counts, result, towns] = await Promise.all([
    // No category here - /directory is every section at once, so the counts are
    // "listings in this governorate" across the whole directory.
    countByGovernorate({}),
    findListings({ locale, ...state, page }),
    countTowns({}),
  ])
  checkPageRange(page, result.totalPages)

  // Only with plans set, and only for the places on this page that take
  // bookings: two reads, never cached. See lib/trip-availability.
  const verdicts = await tripVerdicts(result?.docs ?? [], state.trip ?? null)

  // The plans ride along to the section pages too, so choosing Stay after
  // setting a date does not lose it.
  const tripSuffix = state.trip ? `?${new URLSearchParams(tripParams(state.trip))}` : ''

  const list = listPath && directoryListSchema(result?.docs ?? [], listPath, locale)
  const total = result?.totalDocs ?? 0
  const sections = SECTIONS.filter((section) => !isHrefHidden(`/${section.path}`, hidden))

  return (
    <>
      {/*
        The result count, on its own row above the filters. It used to share this
        row with a List/Map toggle; the map was removed before launch because no
        listing carries coordinates, so there was never anything to draw.
      */}
      <div className="vd-directory-count mt-3">
        {/* Hidden at zero: the empty state below already says it. */}
        {total > 0 ? (
          <p className="text-ink-500 font-mono text-sm tabular-nums">
            {t('resultCount', { count: total })}
          </p>
        ) : null}
      </div>

      {/*
        Navigation, not a filter: these go to the section pages, which is where
        the kind of place is chosen. Kept above the filters so the distinction is
        visible - one row changes the page, the rest narrow it.

        A rail rather than a wrapping row, per the design: the sections plus
        "All" wrapped to three ragged lines on a phone and pushed the listings
        off the screen. Scrolling sideways keeps the whole set one line tall at
        every width, and the rules above and below make it read as a band rather
        than as loose buttons.
      */}
      <DirectoryCategories label={t('sections')}>
        <FilterChip href="/directory" active>
          {t('all')}
        </FilterChip>
        {sections.map((section) => (
          <FilterChip key={section.path} href={`/${section.path}${tripSuffix}`} active={false}>
            {sectionName(section, locale)}
          </FilterChip>
        ))}
        {!isHrefHidden(`/${EVENT_STAFF_SECTION.path}`, hidden) && (
          <FilterChip href={`/${EVENT_STAFF_SECTION.path}`} active={false}>
            {sectionName(EVENT_STAFF_SECTION, locale)}
          </FilterChip>
        )}
      </DirectoryCategories>

      {/* No "When are you going?" on the whole directory (18 November 2026):
          what a date means differs per kind of place, so it is asked in each
          section (Stay asks for nights and rooms). */}

      <ListingFilters
        base="/directory"
        state={state}
        locale={locale}
        counts={counts}
        towns={towns}
        showBookable
      />

      {total > 0 && (
        <p hidden className="vd-directory-result-summary">
          {t('resultCount', { count: total })}
        </p>
      )}
      {list && <JsonLd data={list} />}
      <ListingGrid
        listings={result?.docs ?? []}
        townFilter={state.city ? townFilterLabel(state.city, towns, locale) : null}
        locale={locale}
        // The results are the page. The first card is the largest thing above
        // the fold, so its image is worth preloading. See ListingGrid.
        eager
        trip={state.trip}
        verdicts={verdicts}
        empty={t('resultCount', { count: 0 })}
        emptyBody={anyFilterApplied(state) ? t('emptyFiltered') : t('emptySection')}
        emptyAction={
          anyFilterApplied(state) ? (
            <Link
              href={filterHref('/directory', { amenities: [], trip: state.trip }, {})}
              prefetch={false}
              rel="nofollow"
              className={LINK}
            >
              {t('clearFilters')}
            </Link>
          ) : null
        }
      />

      <Pagination
        page={result?.page ?? 1}
        totalPages={result?.totalPages ?? 1}
        base={filterHref('/directory', state, {})}
      />
    </>
  )
}
