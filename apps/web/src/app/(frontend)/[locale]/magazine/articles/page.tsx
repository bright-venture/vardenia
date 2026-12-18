import { checkPageRange, collectionPage } from '../../../../../lib/collection-page'
import { publicPageCopy } from '../../../../../lib/public-page-copy'
import { PublicPageSchema } from '../../../../../components/PublicPageSchema'
import { PageHero } from '../../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hiddenPages, notFoundIfHidden } from '../../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../../lib/seo'
import { Link } from '../../../../../i18n/routing'
import { findArticles } from '../../../../../lib/articles'
import { ArticleCard } from '../../../../../components/ArticleCard'
import { Pagination } from '../../../../../components/Pagination'

/**
 * Every article, newest first, regardless of which edition it ran in.
 *
 * # Why the skeleton is here rather than in a loading.tsx
 *
 * It was a `loading.tsx`, and that file also covered `articles/[slug]`, which
 * broke the status code on every missing article. A `loading.tsx` puts its
 * whole subtree behind a Suspense boundary, so Next flushes the response head -
 * status line included - before the page runs, and the `notFound()` that
 * follows can change what is rendered but not what has already been sent.
 * `/magazine/articles/no-such-article` answered 200 with the not-found page in
 * it, and so did every invented listing URL under directory/loading.tsx.
 *
 * Measured on a production build, which is the only place it shows: removing
 * the two loading.tsx files turned four such paths from 200 to 404 and changed
 * nothing else.
 *
 * Keep the article links in the initial HTML and reject nonexistent pages
 * before streaming an HTTP 200.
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
  params: Promise<{ pageNumber?: string; locale: string }>
  searchParams: Promise<{ page?: string | string[] }>
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, pageNumber } = await params
  const t = await getTranslations({ locale })
  return buildMetadata({
    seo: undefined,
    title: locale === 'en' ? publicPageCopy['/magazine/articles'].title : t('magazine.articles'),
    description:
      locale === 'en'
        ? publicPageCopy['/magazine/articles'].description
        : t('magazine.articlesMetaDescription'),
    path: collectionPage('/magazine/articles', pageNumber, await searchParams).path,
    locale: isLocale(locale) ? locale : DEFAULT_LOCALE,
  })
}

export default async function ArticlesPage({ params, searchParams }: Props) {
  const { locale, pageNumber } = await params
  if (!isLocale(locale)) notFound()
  await notFoundIfHidden('magazine-articles')
  setRequestLocale(locale)

  const t = await getTranslations()

  const collection = collectionPage('/magazine/articles', pageNumber, await searchParams)

  return (
    <main className="vd-magazine-index vd-magazine-articles">
      <PublicPageSchema
        locale={locale}
        path={collection.path}
        name={locale === 'en' ? publicPageCopy['/magazine/articles'].title : t('magazine.articles')}
        description={
          locale === 'en'
            ? publicPageCopy['/magazine/articles'].description
            : t('magazine.articlesMetaDescription')
        }
        type="CollectionPage"
      />
      <PageHero
        title={t('magazine.articles')}
        intro={t('magazine.articlesMetaDescription')}
        place={1}
        locale={locale}
      >
        {locale === 'en' && (
          <a href="#archive" hidden className="vd-desktop-archive-link">
            Browse articles
          </a>
        )}
        {/* Back to the magazine, unless the admin has it hidden. */}
        {(await hiddenPages()).includes('magazine') ? null : (
          <Link href="/magazine" className="vd-text-link">
            {t('magazine.title')} <span aria-hidden>↗</span>
          </Link>
        )}
      </PageHero>
      <div id="archive" tabIndex={-1} className="vd-editorial-results">
        <ArticleResults locale={locale} page={collection.page} />
      </div>
    </main>
  )
}

/** The part that needs the query string, and therefore the database. */
async function ArticleResults({ locale, page }: { locale: Locale; page: number }) {
  const t = await getTranslations()
  const result = await findArticles({ locale, page })

  checkPageRange(page, result.totalPages)
  return (
    <>
      {result.docs.length === 0 ? (
        <div className="vd-archive-empty text-ink-500 mt-16">
          <p>{t('magazine.noArticles')}</p>
          {!(await hiddenPages()).includes('magazine') && (
            <Link className="vd-text-link" href="/magazine#archive">
              {t('magazine.issues')}
            </Link>
          )}
        </div>
      ) : (
        <div className="vd-editorial-grid mt-10 grid gap-8 sm:grid-cols-2">
          {result.docs.map((article) => (
            <ArticleCard
              key={article.id}
              slug={article.slug ?? ''}
              title={article.title ?? ''}
              excerpt={article.excerpt}
              kind={article.kind}
              publishedAt={article.publishedAt}
              heroImage={article.heroImage as never}
              locale={locale as Locale}
            />
          ))}
        </div>
      )}

      <Pagination
        className="mt-12"
        page={result.page ?? 1}
        totalPages={result.totalPages}
        base="/magazine/articles"
      />
    </>
  )
}
