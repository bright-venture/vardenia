import type { Metadata } from 'next'
// The homepage's own styles, out of the stylesheets every page loads.
import '../../home.css'
import '../../approved-home.css'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale } from '@vardenia/i18n'
import { buildMetadata } from '../../../lib/seo'
import { requireLocale } from '../../../lib/require-locale'
import { findFeaturedListings } from '../../../lib/listings'
import { findHomeListings } from '../../../lib/home-listings'
import { CinematicJourney } from '../../../components/journey/CinematicJourney'
import { MagazineArt } from '../../../components/journey/MagazineArt'
import { HomePlaces } from '../../../components/home/HomePlaces'
import { HOME_PLACES_DESKTOP_LIMIT } from '../../../lib/home-selection'
import { HomeSelection } from '../../../components/home/HomeSelection'
import { Manifesto } from '../../../components/home/Manifesto'
import { hiddenPages } from '../../../lib/hidden-pages'
import { JsonLd } from '../../../components/JsonLd'
import { websiteSchema } from '../../../lib/structured-data'

export const revalidate = 86400
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const lang = isLocale(locale) ? locale : DEFAULT_LOCALE
  const t = await getTranslations({ locale: lang, namespace: 'site' })
  const title = lang === 'en' ? 'Vardenia | Lebanon Travel Guide & Magazine' : t('title')
  return {
    ...buildMetadata({
      seo: undefined,
      title,
      description:
        lang === 'en'
          ? 'Explore Lebanon with Vardenia’s travel magazine and local directory. Find coastal towns, mountain stays, restaurants and stories from across the country.'
          : t('description'),
      path: '/',
      locale: lang,
    }),
    title: { absolute: title },
  }
}
/** Published directory/editorial content; visual-review samples live only in review/. */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  setRequestLocale(locale)
  const [featured, hidden] = await Promise.all([findFeaturedListings({ locale }), hiddenPages()])
  // Pages the admin has hidden (lib/hidden-pages) are never linked to.
  const directoryShown = !hidden.includes('directory')
  const magazineShown = !hidden.includes('magazine')
  // The automatic selection, never repeating a gold listing already in the band above.
  const selected = await findHomeListings({
    locale,
    excludedIds: featured.map((doc) => doc.id),
    limit: locale === 'en' ? HOME_PLACES_DESKTOP_LIMIT : undefined,
  })
  return (
    <main className="vd-main-home" id="homepage">
      <JsonLd data={websiteSchema()} />
      <CinematicJourney
        locale={locale}
        directoryShown={directoryShown}
        directory={
          <>
            <HomePlaces
              listings={featured}
              locale={locale}
              featured
              directoryShown={directoryShown}
              magazineShown={magazineShown}
            />
            <HomeSelection listings={selected} locale={locale} directoryShown={directoryShown} />
          </>
        }
        connection={
          <>
            <Manifesto />
            {/* "From paper to place" (PrintConnection) was removed from the
                homepage on 29 November 2026 at the designer's request. The
                component and its tests are kept for reuse elsewhere. */}
          </>
        }
        booklet={<MagazineArt magazineShown={magazineShown} />}
      />
    </main>
  )
}
