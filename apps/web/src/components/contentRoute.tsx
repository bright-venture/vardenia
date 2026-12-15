import { JsonLd } from './JsonLd'
import { pageSchema } from '../lib/structured-data'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale } from '@vardenia/i18n'
import { contentPage, type ContentPageSlug } from '../lib/pages'
import { standingPageMetadata } from '../lib/standing-page-seo'
import { hiddenPages } from '../lib/hidden-pages'
import { ContentPageView } from './ContentPage'

/**
 * The standing pages, from one place.
 *
 * # Why they are static routes and not one dynamic segment
 *
 * `/about` is a single-segment path, and so is `/stay`. There is already a
 * top-level `[section]` route serving the seven directory sections, and two
 * dynamic segments cannot share a level - so a second one would collide.
 *
 * Static route folders win over a dynamic sibling in Next. Each file names
 * its slug and shares the same template here.
 */

/** Exported because the route files re-export functions typed with it. */
export interface ContentRouteProps {
  params: Promise<{ locale: string }>
}

export function contentRoute(slug: ContentPageSlug) {
  async function generateMetadata({ params }: ContentRouteProps): Promise<Metadata> {
    const { locale } = await params
    return standingPageMetadata(slug, isLocale(locale) ? locale : DEFAULT_LOCALE)
  }

  async function Page({ params }: ContentRouteProps) {
    const { locale } = await params
    if (!isLocale(locale)) notFound()
    setRequestLocale(locale)

    /**
     * Null is unreachable: the slug is a literal checked by the compiler against
     * the keys of CONTENT_PAGES. The check is here so that deleting a page from
     * lib/pages gives a 404 rather than a crash on a live route.
     */
    const page = contentPage(slug, locale)
    if (!page) notFound()

    // Hidden from the admin's Settings page (lib/hidden-pages): not found, as
    // if the page did not exist, until it is shown again.
    const hidden = await hiddenPages()
    if (hidden.includes(slug)) notFound()

    return (
      <>
        <JsonLd
          data={pageSchema({
            locale,
            path: `/${slug}`,
            name: page.title,
            description: page.intro,
            type: slug === 'about' ? 'AboutPage' : slug === 'contact' ? 'ContactPage' : 'WebPage',
            questions: slug === 'faq' ? page.sections : undefined,
          })}
        />
        <ContentPageView page={page} slug={slug} locale={locale} hidden={hidden} />
      </>
    )
  }

  return { generateMetadata, Page }
}
