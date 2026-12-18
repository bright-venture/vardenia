import { publicFields } from '../../../../../../lib/directory-public'
import { articleSummary } from '../../../../../../lib/plain-text'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { notFoundIfHidden } from '../../../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { LOCALES, formatDate, isLocale, type Locale } from '@vardenia/i18n'
import { findArticleBySlug, findAllArticleSlugs } from '../../../../../../lib/articles'
import { isSeedTitleArt, resolveImage } from '../../../../../../lib/media'
import { buildMetadata } from '../../../../../../lib/seo'
import { articleSchema } from '../../../../../../lib/structured-data'
import { Breadcrumbs } from '../../../../../../components/Breadcrumbs'
import { JsonLd } from '../../../../../../components/JsonLd'
import { kindLabel, printCredit } from '../../../../../../lib/editorial'
import { ListingCard } from '../../../../../../components/ListingCard'

/**
 * An editorial story.
 *
 * Two things here are obligations rather than features: the paid-partnership
 * label, which must be visible on any sponsored piece, and the print credit,
 * which is how a reader who scanned a code confirms they reached the right story.
 */

// Cached for a day and regenerated in the background. See magazine/page.tsx.
export const revalidate = 86400

interface Params {
  params: Promise<{ locale: string; slug: string }>
}

/**
 * Prerender every known slug, at both locales.
 *
 * Without this the route has no static params, so Next serves it fully dynamic:
 * the response carried "Cache-Control: no-store" and every single request paid
 * for the database round trips. With it, pages are built once and then served
 * from cache, refreshed by the revalidate window above.
 *
 * `dynamicParams` stays at its default of true, so a slug created after the
 * build still renders on demand rather than 404ing - it just misses the cache
 * the first time.
 */
export async function generateStaticParams() {
  const slugs = await findAllArticleSlugs()
  return LOCALES.flatMap((locale) => slugs.map((slug) => ({ locale, slug })))
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params
  if (!isLocale(locale)) return {}

  const article = await findArticleBySlug(slug, locale)
  if (!article) return {}

  return buildMetadata({
    seo: article.seo,
    title: article.title,
    description: articleSummary(article, locale),
    fallbackImage: article.heroImage as never,
    path: `/magazine/articles/${slug}`,
    type: 'article',
    publishedTime: article.publishedAt,
    locale,
  })
}

export default async function ArticlePage({ params }: Params) {
  const { locale, slug } = await params
  if (!isLocale(locale)) notFound()
  // Hiding Articles hides each article too.
  await notFoundIfHidden('magazine-articles')
  setRequestLocale(locale)

  const article = await findArticleBySlug(slug, locale)
  if (!article) notFound()

  const t = await getTranslations()
  const hero = resolveImage(article.heroImage as never, 'hero')
  const credit = printCredit(article.print as never, locale)
  const sponsor = article.sponsoredBy as { name?: string | null } | null
  // At depth 3 these arrive as full documents, but Payload types them as
  // "id or document" because a shallower query would return ids. Keep only the
  // resolved ones; an unresolved id has nothing to render anyway.
  const featured = ((article.featuredBusinesses ?? []) as unknown[])
    .filter(
      (entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null,
    )
    .map((business) => publicFields(business, locale))
  const author = article.author as { name?: string | null } | null

  return (
    <main>
      <article className="vd-article pb-24">
        <JsonLd data={articleSchema(article as never, locale as Locale)} />

        {hero ? (
          <div
            data-title-art={isSeedTitleArt(article.heroImage) || undefined}
            className="vd-article-photo bg-surface-sunken relative aspect-[16/9] w-full md:aspect-[21/9]"
          >
            <Image
              src={hero.src}
              alt={hero.alt}
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          </div>
        ) : null}

        <div className="vd-article-copy mx-auto max-w-3xl px-6 pt-10">
          <Breadcrumbs
            locale={locale}
            home={t('nav.homepage')}
            parent={{ path: '/magazine/articles', name: t('magazine.articles') }}
            current={{ path: `/magazine/articles/${slug}`, name: article.title }}
          />
          <p className="text-gold-700 text-xs uppercase tracking-[0.2em]">
            {kindLabel(article.kind, locale as Locale)}
          </p>

          <h1
            dir="auto"
            className="font-display text-ink-900 mt-3 text-4xl leading-tight md:text-5xl"
          >
            {article.title}
          </h1>

          {article.excerpt ? <p className="text-ink-700 mt-6 text-lg">{article.excerpt}</p> : null}

          <div className="text-ink-500 border-ink-100 mt-8 flex flex-wrap gap-x-4 gap-y-1 border-t pt-4 text-sm">
            {author?.name ? <span>{t('article.byAuthor', { name: author.name })}</span> : null}
            {article.publishedAt ? (
              <time dateTime={article.publishedAt}>
                {formatDate(new Date(article.publishedAt), locale as Locale)}
              </time>
            ) : null}
            {credit ? <span className="text-ink-500">{credit}</span> : null}
          </div>

          {/*
          Disclosure, not decoration. A sponsored feature must say so before the
          reader starts reading it, not in small print at the end.
        */}
          {article.kind === 'sponsored' ? (
            <p className="border-gold-500 bg-gold-100 text-ink-700 mt-6 border-s-2 px-4 py-3 text-sm">
              {sponsor?.name
                ? t('article.paidPartnershipWith', { sponsor: sponsor.name })
                : t('article.paidPartnership')}
            </p>
          ) : null}

          {article.body ? (
            <div className="prose-vardenia mt-10">
              <RichText data={article.body as never} />
            </div>
          ) : null}
        </div>

        {featured.length > 0 ? (
          <section className="mx-auto mt-16 max-w-6xl px-6">
            <h2 className="text-ink-500 text-xs uppercase tracking-widest">
              {t('magazine.placesInStory')}
            </h2>
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((business) => (
                <ListingCard
                  key={String(business.id)}
                  slug={String(business.slug ?? '')}
                  name={String(business.name ?? '')}
                  tagline={business.tagline as string | null}
                  category={business.category as string | null}
                  region={business.region as string | null}
                  town={business.town as string | null}
                  townAr={business.townAr as string | null}
                  verified={business.verified as boolean | null}
                  heroImage={business.heroImage as never}
                  locale={locale}
                />
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </main>
  )
}
