import type { Metadata, Viewport } from 'next'
import { colors } from '@vardenia/tokens'
import { notFound } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { dirFor, isLocale, LOCALES, type Locale } from '@vardenia/i18n'
import { PageMotion } from '../../../components/editorial/PageMotion'
import { CinematicGrade } from '../../../components/journey/CinematicGrade'
import { SiteHeader } from '../../../components/SiteHeader'
import { SiteAnnouncements } from '../../../components/header/SiteAnnouncements'
import { SiteFooter } from '../../../components/SiteFooter'
import { WhatsAppButton } from '../../../components/WhatsAppButton'
import { SavedProvider } from '../../../components/SavedProvider'
import { getPathname } from '../../../i18n/routing'
import { Analytics } from '../../../components/Analytics'
import { ServiceWorker } from '../../../components/ServiceWorker'
import { TitleFitter } from '../../../components/TitleFitter'
import { JsonLd } from '../../../components/JsonLd'
import { isIndexingAllowed } from '../../../lib/indexing'
import { organizationSchema } from '../../../lib/structured-data'
import { FONT_VARIABLES } from '../../fonts'
import '../../globals.css'
import '../../redesign.css'
import '../../inner-pages.css'
import '../../home-finish.css'
// English desktop design updates (designer, 19 November 2026).
import '../../desktop-pages.css'
import '../../remaining-desktop.css'
import '../../all-screens.css'
import '../../pinned-photos.css'
import '../../interaction-feedback.css'

/**
 * Site-level metadata, per locale.
 *
 * This was a static `metadata` export, which cannot see the locale - so the
 * Arabic homepage carried the English title and description. That is not
 * cosmetic: the title and description are what a search engine shows in its
 * results, so the Arabic version was competing for Arabic searches with English
 * text. Individual pages already build their own via lib/seo.ts; this is the
 * fallback they inherit from.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'site' })

  return {
    /**
     * Absolute base for every relative URL in metadata.
     *
     * Without it Next emits canonical and hreflang as paths. Browsers resolve
     * those fine, but Google's hreflang spec requires fully-qualified URLs and
     * ignores relative ones - which would silently undo the whole point of
     * declaring the English and Arabic versions as translations.
     *
     * Falls back to localhost so a developer build does not crash; production
     * must have NEXT_PUBLIC_SITE_URL set, which is already true because the QR
     * codes depend on it.
     */
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    title: {
      default: t('title'),
      template: t('titleTemplate'),
    },
    description: t('description'),

    /**
     * Site-wide noindex until the directory has content. See lib/indexing.
     *
     * Set here so the pages that do not go through `buildMetadata` - the home
     * page, the directory index, the magazine index - are covered too. The four
     * page types that do use `buildMetadata` apply the same rule themselves,
     * because a child's `robots` field replaces this one rather than merging
     * with it.
     */
    robots: isIndexingAllowed() ? undefined : { index: false, follow: false },

    /**
     * The default social card for every page that does not set its own.
     *
     * Listings, articles and issues replace this with their own hero image
     * through `buildMetadata`; everything else - the homepage, the directory and
     * section indexes, the standing pages - inherits this branded card, so a link
     * to any of them shared in a chat or a post shows the mark rather than a bare
     * title. `metadataBase` makes the relative path absolute, which is what a
     * scraper needs.
     */
    openGraph: {
      type: 'website',
      siteName: 'Vardenia',
      title: t('title'),
      description: t('description'),
      images: [{ url: '/og-default.png', width: 1200, height: 630, alt: 'Vardenia' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: t('title'),
      description: t('description'),
      images: ['/og-default.png'],
    },
  }
}

/**
 * The colour a phone's browser paints its address bar, the same paper ground
 * as the page and the home screen icon (app/manifest). Without it Chrome used
 * its own grey bar above an ivory page.
 */
export const viewport: Viewport = { themeColor: colors.surface.base }

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }))
}

export default async function FrontendLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  // Required for static rendering of localized routes.
  setRequestLocale(locale)

  // Static both: the words come from the message catalogue and the sign-in path
  // from the router. Nothing here reads a cookie, so the layout - and every page
  // under it - stays statically rendered. See components/SavedProvider.
  const t = await getTranslations('common')
  const loginPath = getPathname({ locale, href: '/account/login' })

  return (
    // The font variables go on <html> rather than <body> so that anything
    // rendered into a portal or outside the body flow still resolves them.
    <html lang={locale} dir={dirFor(locale)} className={FONT_VARIABLES}>
      {/* The flex column keeps the footer at the bottom on short pages
          (a 404 or an empty directory) instead of floating mid-screen. */}
      <body className="vd-public bg-surface-base text-ink-900 flex min-h-screen flex-col antialiased">
        <CinematicGrade />
        {/* Locale passed explicitly so client components rendered outside a
            page - the error and not-found boundaries - can still read it. */}
        {/* Identifies the publisher once, on every page, so search engines tie
            the site to one entity rather than to unattributed pages. */}
        <a className="vd-skip-link" href="#vd-content">
          {t('skipToContent')}
        </a>
        <JsonLd data={organizationSchema()} />

        {/* Renders nothing unless the analytics variables are set, so local
            and preview builds stay out of the numbers. See lib/analytics. */}
        <Analytics />
        <ServiceWorker />
        {/* Titles never run past two lines, in any language (29 Nov 2026). */}
        <TitleFitter />

        {/* Messages are inherited, not passed.

            They used to be passed explicitly, with a note saying the provider
            inherits the locale, the timezone and `now` from the request config
            but not the catalogue - true, and checked, in v3. v4 inherits the
            catalogue as well, so the prop is now the thing that would need
            justifying rather than its absence.

            The inherited value comes from i18n/request.ts, which is where the
            catalogue was being read from anyway. Both together are a couple of
            kilobytes, so the whole thing still ships rather than being sliced
            per route - `messages={null}` is the opt-out if that ever changes. */}
        <NextIntlClientProvider locale={locale}>
          <SavedProvider loginPath={loginPath} saveLabel={t('save')} savedLabel={t('saved')}>
            {/* The slim strip of messages above the header; it scrolls away, the
                header stays (components/header/AnnouncementBar). */}
            <SiteAnnouncements />
            <SiteHeader locale={locale as Locale} />
            <div id="vd-content" className="flex-1" tabIndex={-1}>
              <PageMotion>{children}</PageMotion>
            </div>
            <SiteFooter locale={locale as Locale} />
            {/* Renders nothing until NEXT_PUBLIC_WHATSAPP_NUMBER is set. */}
            <WhatsAppButton />
          </SavedProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
