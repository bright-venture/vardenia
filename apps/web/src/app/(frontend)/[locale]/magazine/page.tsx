import { publicPageCopy } from '../../../../lib/public-page-copy'
import { EnglishPageSchema } from '../../../../components/EnglishPageSchema'
import { DesktopEditionView } from '../../../../components/editorial/DesktopEditionView'
import { readerIssues, issueCover } from '../../../../lib/issue-presentation'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { hiddenPages, notFoundIfHidden } from '../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../lib/seo'
import { Link, getPathname } from '../../../../i18n/routing'
import { findArticles } from '../../../../lib/articles'
import { findIssues } from '../../../../lib/issues'
import { resolveImage } from '../../../../lib/media'
import { EditorialIntro } from '../../../../components/journey/EditorialIntro'
import { ArticleCard } from '../../../../components/ArticleCard'
import { ButtonLink } from '../../../../components/ui'

/**
 * The magazine hub: the current edition, then recent stories.
 *
 * Deliberately not a third list. It answers "what is out now" and "what should
 * I read", and sends anyone who wants everything to /articles or /issues.
 */

/**
 * Revalidate every hour. This number is the one every cached page copies.
 *
 * Without it the page is prerendered once at build and never again: publishing
 * an issue would leave the live site showing the old one until the next deploy.
 * That was the actual behaviour before this line existed.
 *
 * # Why an hour, when it was a minute
 *
 * A minute was chosen against database latency alone - a round trip costs 300ms,
 * a minute-old list costs nothing - and on that reasoning shorter always looked
 * better. It missed that on a host billing for compute, every expiry is a
 * function invocation and two queries to Frankfurt, paid the next time anybody
 * asks for the page.
 *
 * # How much this actually saves today: less than it looks
 *
 * Regeneration is request-driven, not a timer, so a page nobody visits costs
 * nothing at any window. A live listing page was serving with `Age: 13299` -
 * stale for three and a half hours - which is what low traffic against a
 * sixty-second window really looks like.
 *
 * So this is insurance rather than a measured saving: it is the number that
 * decides the bill the day the magazine ships and the scans start. Under real
 * traffic a minute means one reader refreshing a page regenerates it sixty times
 * an hour, for editorial that changes when a person presses a button.
 *
 * # It costs the reader nothing
 *
 * Stale-while-revalidate: a stale page is served immediately and refreshed
 * behind the request. Lengthening the window changes how current the content is,
 * never how long anybody waits for it.
 *
 * # An hour is not how long an edit takes to appear
 *
 * Publishing anything in Businesses fires `revalidateTag('businesses')` - see
 * hooks/revalidateListings, which exists because a stale directory read as a
 * broken filter. That clears the cached queries immediately, whatever this says.
 * The window is the ceiling for a change made behind Payload's back, straight in
 * the database.
 */
export const revalidate = 3600

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale })
  return buildMetadata({
    seo: undefined,
    title: locale === 'en' ? publicPageCopy['/magazine'].title : t('magazine.title'),
    description:
      locale === 'en' ? publicPageCopy['/magazine'].description : t('magazine.metaDescription'),
    path: '/magazine',
    locale: isLocale(locale) ? locale : DEFAULT_LOCALE,
  })
}

export default async function MagazinePage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  await notFoundIfHidden('magazine')
  setRequestLocale(locale)

  const t = await getTranslations()
  const [articles, issues, hidden] = await Promise.all([
    findArticles({ locale, perPage: 6 }),
    findIssues(locale),
    hiddenPages(),
  ])
  // Pages the admin has hidden (lib/hidden-pages): their blocks go with them.
  const issuesShown = !hidden.includes('magazine-issues')
  const articlesShown = !hidden.includes('magazine-articles')

  const current = issues.docs[0]
  const desktopIssue = locale === 'en' ? readerIssues(issues.docs)[0] : current
  function featuredIssue(current: (typeof issues.docs)[number]) {
    const cover = resolveImage(issueCover(current, locale), 'portrait')
    return (
      <section className="vd-current-issue border-ink-100 mt-12 grid gap-8 border-t pt-12 md:grid-cols-[200px_minmax(0,1fr)]">
        <Link href={`/magazine/issues/${current.slug}`} className="group block">
          <div className="bg-surface-sunken relative aspect-[3/4] overflow-hidden">
            {cover ? (
              <Image
                src={cover.src}
                alt={cover.alt}
                fill
                sizes="200px"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : null}
          </div>
        </Link>

        <div>
          <p className="text-ink-500 text-xs uppercase tracking-widest">
            {t('magazine.currentIssue')}
          </p>
          <h2 className="font-display text-ink-900 mt-2 text-3xl leading-snug">
            <Link href={`/magazine/issues/${current.slug}`}>{current.title}</Link>
          </h2>
          {current.season ? <p className="text-ink-500 mt-2 text-sm">{current.season}</p> : null}

          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href={`/magazine/issues/${current.slug}`} variant="solid">
              {t('magazine.whatsInIssue')}
            </ButtonLink>
            <ButtonLink href="/magazine/issues" variant="outline">
              {t('magazine.allIssues')}
            </ButtonLink>
          </div>
        </div>
      </section>
    )
  }

  return (
    <main className="vd-magazine-index mx-auto max-w-6xl px-6 py-16">
      <EnglishPageSchema
        locale={locale}
        path={'/magazine'}
        name={publicPageCopy['/magazine'].title}
        description={publicPageCopy['/magazine'].description}
        type="CollectionPage"
      />
      <EditorialIntro locale={locale} kind="magazine">
        {locale === 'en' && issuesShown && desktopIssue && (
          <Link
            hidden
            className="vd-current-issue-link vd-button"
            href={`/magazine/issues/${desktopIssue.slug}`}
          >
            Explore {desktopIssue.title}
          </Link>
        )}
      </EditorialIntro>

      {current && issuesShown ? (
        desktopIssue?.id !== current.id ? (
          <DesktopEditionView
            locale={locale}
            desktop={desktopIssue ? featuredIssue(desktopIssue) : null}
          >
            {featuredIssue(current)}
          </DesktopEditionView>
        ) : (
          featuredIssue(current)
        )
      ) : null}

      {articlesShown ? (
        <section className="vd-latest-articles border-ink-100 mt-16 border-t pt-12">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-ink-500 text-xs uppercase tracking-widest">
              {t('magazine.latestArticles')}
            </h2>
            <Link
              href="/magazine/articles"
              className="text-gold-700 text-sm underline underline-offset-4"
            >
              {t('magazine.allArticles')}
            </Link>
          </div>

          {articles.docs.length === 0 ? (
            <p className="text-ink-500 mt-6 text-sm">{t('magazine.noArticles')}</p>
          ) : (
            <div className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {articles.docs.map((article) => (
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
        </section>
      ) : null}
      <p className="border-ink-100 mt-12 border-t pt-6">
        {/* A document navigation applies the game's microphone permissions. */}
        <a href={getPathname({ locale, href: '/magazine/in-one-breath' })} className="underline underline-offset-4">
          <span lang="en">Play In one breath</span>
          {' · '}
          <bdi lang="ar" dir="rtl">العب «بنَفَس واحد»</bdi>
        </a>
      </p>
    </main>
  )
}
