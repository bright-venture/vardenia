import type { Metadata } from 'next'
// The homepage's own styles, out of the stylesheets every page loads.
import '../../home.css'
import '../../approved-home.css'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale } from '@vardenia/i18n'
import { alternatesFor, buildMetadata } from '../../../lib/seo'
import { requireLocale } from '../../../lib/require-locale'
import { findFeaturedListings } from '../../../lib/listings'
import { findHomeListings } from '../../../lib/home-listings'
import { findIssues } from '../../../lib/issues'
import { CinematicJourney } from '../../../components/journey/CinematicJourney'
import { MagazineArt } from '../../../components/journey/MagazineArt'
import { HomePlaces } from '../../../components/home/HomePlaces'
import { HOME_PLACES_DESKTOP_LIMIT } from '../../../lib/home-selection'
import { HomeSelection } from '../../../components/home/HomeSelection'
import { Manifesto } from '../../../components/home/Manifesto'
import { hiddenPages } from '../../../lib/hidden-pages'

export const revalidate = 3600
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  if (locale === 'en') {
    const title = 'Vardenia | Lebanon Travel Guide & Magazine'
    return {
      ...buildMetadata({
        seo: undefined,
        title,
        description:
          'Explore Lebanon with Vardenia’s travel magazine and local directory. Find coastal towns, mountain stays, restaurants and stories from across the country.',
        path: '/',
        locale,
      }),
      title: { absolute: title },
    }
  }
  return { alternates: alternatesFor('/', isLocale(locale) ? locale : DEFAULT_LOCALE) }
}
/** Published directory/editorial content; visual-review samples live only in review/. */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  setRequestLocale(locale)
  const j = await getTranslations('journey')
  const t = await getTranslations('homeFinish')
  const [featured, issues, hidden] = await Promise.all([
    findFeaturedListings({ locale }),
    findIssues(locale),
    hiddenPages(),
  ])
  // Pages the admin has hidden (lib/hidden-pages) are never linked to.
  const directoryShown = !hidden.includes('directory')
  const magazineShown = !hidden.includes('magazine')
  const issuesShown = !hidden.includes('magazine-issues')
  // The automatic selection, never repeating a gold listing already in the band above.
  const selected = await findHomeListings({
    locale,
    excludedIds: featured.map((doc) => doc.id),
    limit: locale === 'en' ? HOME_PLACES_DESKTOP_LIMIT : undefined,
  })
  const issue = issues.docs[0]
  const allLebanon = issues.docs.find((edition) => edition.slug === 'all-lebanon')
  const desktopIssueHref = issuesShown && allLebanon ? '/magazine/issues/all-lebanon' : null
  return (
    <main className="vd-main-home" id="homepage">
      <CinematicJourney
        locale={locale}
        directoryShown={directoryShown}
        magazineShown={magazineShown}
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
        magazine={
          <MagazineArt
            title={issue?.title ?? t('magazineName')}
            // The current issue, else the magazine page, else no link at all.
            href={
              issue && issuesShown
                ? `/magazine/issues/${issue.slug}`
                : magazineShown
                  ? '/magazine'
                  : null
            }
            openLabel={issue && issuesShown ? t('openIssue') : j('readMagazine')}
            desktopIssueHref={locale === 'en' ? desktopIssueHref : undefined}
          />
        }
      />
    </main>
  )
}
