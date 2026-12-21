import { publicPageCopy } from '../../../../lib/public-page-copy'
import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hiddenPages, isHrefHidden } from '../../../../lib/hidden-pages'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale } from '@vardenia/i18n'
import { buildMetadata } from '../../../../lib/seo'
import { EditorialIntro } from '../../../../components/journey/EditorialIntro'
import { IssueArchive } from '../../../../components/magazine/IssueArchive'
import { ButtonLink } from '../../../../components/ui'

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
 *
 * # A day since 14 December 2026
 *
 * "It costs the reader nothing" was not quite true on Netlify: serving the stale
 * copy still goes through the server, and on a quiet site an expired page met a
 * server that had gone to sleep. Real visitors waited 4 to 7 s on about one
 * visit in twenty (Sentry). Kept a day, a page rarely expires between edits.
 * Edits clear it as before (businesses, issues, media, QR codes, reviews, room
 * types, Settings, and articles since the same day), and "Open now" is decided
 * in the browser (components/OpenNow), so nothing on these pages goes stale with
 * the clock.
 */
export const revalidate = 86400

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
  setRequestLocale(locale)

  const t = await getTranslations()
  const hidden = await hiddenPages()
  if (isHrefHidden('/magazine', hidden)) notFound()
  if (hidden.includes('magazine')) {
    return (
      <main className="vd-magazine-index mx-auto max-w-6xl px-6 py-16">
        <PublicPageSchema
          locale={locale}
          path="/magazine"
          name={t('magazine.issues')}
          description={t('magazine.metaDescription')}
          type="CollectionPage"
        />
        <IssueArchive locale={locale} standalone />
      </main>
    )
  }

  const issuesShown = !hidden.includes('magazine-issues')

  return (
    <main className="vd-magazine-index mx-auto max-w-6xl px-6 py-16">
      <PublicPageSchema
        locale={locale}
        path={'/magazine'}
        name={locale === 'en' ? publicPageCopy['/magazine'].title : t('magazine.title')}
        description={
          locale === 'en' ? publicPageCopy['/magazine'].description : t('magazine.metaDescription')
        }
        type="CollectionPage"
      />
      <EditorialIntro locale={locale} kind="magazine" />

      {issuesShown && (
        <a href="#archive" className="vd-text-link">
          {t('magazine.issues')} ↓
        </a>
      )}
      {issuesShown && <IssueArchive locale={locale} />}

      {/* The way in for a business, at the end of the page (designer, 29 Nov 2026). */}
      <section className="vd-magazine-join mt-16 flex flex-col items-start gap-4">
        <h2 className="text-ink-900 text-[clamp(28px,3vw,40px)] leading-tight">
          {t('nav.beInMagazine')}
        </h2>
        <p className="text-ink-500 text-base">{t('nav.beInMagazineNote')}</p>
        <ButtonLink href="/magazine-places" variant="solid">
          {t('nav.beInMagazine')}
        </ButtonLink>
      </section>
    </main>
  )
}
