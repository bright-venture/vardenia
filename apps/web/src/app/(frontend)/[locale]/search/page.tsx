import { hiddenPages } from '../../../../lib/hidden-pages'
import { PageHero } from '../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { useTranslations } from 'next-intl'
import { isLocale } from '@vardenia/i18n'
import { Link } from '../../../../i18n/routing'
import { normaliseSearchPage, search } from '../../../../lib/search'
import { ListingGrid } from '../../../../components/ListingGrid'
import { ArticleCard } from '../../../../components/ArticleCard'
import { BEIRUT_GUIDE_PATH, BYBLOS_GUIDE_PATH } from '../../../../components/journey/destinations'
import { SearchForm } from '../../../../components/SearchForm'
import { SearchPagination, type SearchParams } from './SearchPagination'

/**
 * Search across listings and editorial.
 *
 * # Dynamic, and noindex
 *
 * A search result page is generated from whatever somebody typed. Indexing it
 * lets a crawler wander an unbounded space of near-identical pages, and worse,
 * lets anybody put words on our domain by linking to a query - the classic way a
 * search page becomes a spam vector. `robots: noindex, follow` keeps the links
 * out of it useful while keeping the page itself out of the index.
 *
 * # No results is a real state, not an error
 *
 * With a young catalogue most searches will find nothing, and that has to read
 * as "nothing matched" with somewhere to go next, rather than as a broken page.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
  searchParams: Promise<SearchParams>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale })
  return {
    title: t('search.title'),
    robots: { index: false, follow: true },
  }
}

// These two published walks live outside the CMS article search.
function matchingGuide(query: string | null) {
  const city = query?.toLowerCase().replace(/ (?:travel )?guide$/, '')
  if (city === 'beirut') {
    return {
      href: BEIRUT_GUIDE_PATH,
      title: 'Beirut travel guide',
      summary:
        'Walk from the downtown clock tower to the waterfront and follow the Corniche to Raouché.',
    }
  }
  if (city === 'byblos' || city === 'jbeil' || city === 'jbail') {
    return {
      href: BYBLOS_GUIDE_PATH,
      title: 'Byblos (Jbeil) travel guide',
      summary: 'Walk from the old harbour through the souk to the archaeological site.',
    }
  }
  return null
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const queryParams = await searchParams
  const q = typeof queryParams.q === 'string' ? queryParams.q : ''
  const t = await getTranslations()
  const results = await search({
    locale,
    q,
    listingsPage: normaliseSearchPage(queryParams.listingsPage),
    articlesPage: normaliseSearchPage(queryParams.articlesPage),
  })

  const guide = locale === 'en' ? matchingGuide(results.query) : null
  const total = results.total + (guide ? 1 : 0)
  return (
    <main className="vd-search-page" data-has-query={results.query !== null}>
      {results.query === null ? (
        <PageHero title={t('search.title')} intro={t('search.prompt')} place={2} locale={locale}>
          <SearchForm locale={locale} />
          {locale === 'en' && (
            <nav className="vd-search-examples" aria-label="Example searches">
              <span>Try</span>
              {['Beirut', 'Byblos', 'Baalbek'].map((place) => (
                <Link key={place} href={`/search?q=${encodeURIComponent(place)}`}>
                  {place}
                </Link>
              ))}
            </nav>
          )}
        </PageHero>
      ) : (
        <header className="vd-search-query">
          <h1 className="text-4xl sm:text-5xl">{t('search.title')}</h1>
          <SearchForm locale={locale} initial={results.query} compact />
        </header>
      )}
      <div className="vd-search-results">
        {results.query === null ? (
          <Prompt />
        ) : total === 0 ? (
          <NoResults
            query={results.query}
            directoryShown={!(await hiddenPages()).includes('directory')}
          />
        ) : (
          <>
            <p dir="auto" className="text-ink-500 pt-5 text-sm [overflow-wrap:anywhere]">
              {t('search.resultCount', { count: total, query: results.query })}
            </p>
            {guide && (
              <section className="border-ink-100 border-b py-6">
                <h2 className="text-ink-900 text-3xl">
                  <Link className="underline-offset-4 hover:underline" href={guide.href}>
                    {guide.title} <span aria-hidden>↗</span>
                  </Link>
                </h2>
                <p className="text-ink-700 mt-2">{guide.summary}</p>
              </section>
            )}
            {results.listings.totalDocs > 0 ? (
              <section className="mt-8">
                <h2 id="search-places" className="text-ink-900 text-3xl">
                  {t('search.places')}
                </h2>
                <div className="mt-8">
                  <ListingGrid
                    listings={results.listings.docs}
                    locale={locale}
                    // Listings are the first block of results on the page.
                    eager
                    empty={t('search.nothing')}
                  />
                </div>
                <SearchPagination
                  page={results.listings.page}
                  totalPages={results.listings.totalPages}
                  pageKey="listingsPage"
                  searchParams={queryParams}
                  labelledBy="search-places"
                />
              </section>
            ) : null}

            {results.articles.totalDocs > 0 ? (
              <section className="border-ink-100 mt-16 border-t pt-10">
                <h2 id="search-reading" className="text-ink-900 text-3xl">
                  {t('search.reading')}
                </h2>
                <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {results.articles.docs.map((article) => (
                    <ArticleCard
                      key={article.id}
                      slug={article.slug ?? ''}
                      title={article.title ?? ''}
                      excerpt={article.excerpt}
                      kind={article.kind}
                      heroImage={article.heroImage as never}
                      publishedAt={article.publishedAt}
                      locale={locale}
                    />
                  ))}
                </div>
                <SearchPagination
                  page={results.articles.page}
                  totalPages={results.articles.totalPages}
                  pageKey="articlesPage"
                  searchParams={queryParams}
                  labelledBy="search-reading"
                />
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  )
}

/** Before anything has been typed. */
function Prompt() {
  const t = useTranslations('search')
  return (
    <p className="font-display text-ink-500 mt-14 max-w-lg text-2xl leading-snug">{t('prompt')}</p>
  )
}

/**
 * Nothing matched.
 *
 * Offers the directory rather than only apologising: with a catalogue this
 * young, "nothing matched" is usually a fact about us rather than about the
 * search, and browsing is the thing that actually helps.
 */
function NoResults({ query, directoryShown }: { query: string; directoryShown: boolean }) {
  const nav = useTranslations('nav')
  const t = useTranslations('search')
  return (
    <div className="mt-14">
      {/* The query set in display type rather than the apology. `dir="auto"` so
          an Arabic term is not reversed inside an English sentence. */}
      <p
        dir="auto"
        className="font-display text-ink-700 max-w-lg text-2xl leading-snug [overflow-wrap:anywhere]"
      >
        {t('noResultsFor', { query })}
      </p>
      <p className="text-ink-500 mt-3 text-sm">{t('noResultsHint')}</p>
      <Link
        href={directoryShown ? '/directory' : '/'}
        className="text-gold-700 hover:text-ink-900 mt-6 inline-flex min-h-11 items-center underline underline-offset-4"
      >
        {directoryShown ? t('browse') : nav('homepage')}
      </Link>
    </div>
  )
}
