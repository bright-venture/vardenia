import { PageHero } from '../../../../../../components/editorial/PageHero'
import Image from 'next/image'
import { ownerListingPhotos } from '../../../../../../lib/partner-listing-photos'
import { placeListings } from '../../../../../../lib/partner-place'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
import { Link } from '../../../../../../i18n/routing'
import { currentOwner, ownerListings } from '../../../../../../lib/session'
import { LINK, NOTICE_INFO } from '../../../../../../components/formStyles'
import { QrCodePanel } from '../../../../../../components/QrCodePanel'

/**
 * Everything about the listing that is not a booking.
 *
 * The public page and the printed code. Both are read or changed occasionally -
 * a partner opens this when they print table cards - which is exactly why they
 * are no longer stacked underneath the reservation book somebody reads every
 * service. The closed dates moved to Listing details on 9 December 2026, under
 * the opening hours, so everything about when the place is open is on one page.
 *
 * Dynamic and noindex, like the book: it is one account's own page.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partner' })
  return { title: t('tabListing'), robots: { index: false, follow: false } }
}

export default async function PartnerListingPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('partner')
  const owner = await currentOwner()

  if (!owner) {
    return (
      <main data-gate="listings" className="vd-account-gate">
        <PageHero title={t('title')} intro={t('signInToSee')} place={5} locale={locale}>
          <Link href="/partner/login" className="vd-button">
            {t('signIn')} <span aria-hidden>↗</span>
          </Link>
        </PageHero>
      </main>
    )
  }

  const [listings, photos, places] = await Promise.all([
    placeListings(),
    ownerListingPhotos(),
    ownerListings(),
  ])
  const place = listings[0]
  const hero = photos.find((photo) => photo.id === place?.id)?.hero

  /** Only a published listing has a public page to send anybody to. */
  const published = listings.filter((listing) => listing.published && listing.slug)
  // Nightlife and guided tours: booking is on its way, so say why there is no
  // Bookings tab yet (15 December 2026).
  const bookingSoon = listings.some((listing) => listing.bookingSoon && !listing.canBook)

  return (
    <>
      <h1>{t('tabListing')}</h1>
      {bookingSoon ? (
        <p className={`${NOTICE_INFO} mt-8`} role="note">
          {t('bookingSoonNote')}
        </p>
      ) : null}

      {/*
        The way out to their own listing, as the public reads it.

        An owner had no way to see the page they are listed on without hunting
        for it, which meant nobody ever looked - and the listing is the thing
        they are paying for.

        A draft has no public page, so it gets no link rather than a link to a
        404. When a listing exists and none are published, that is said in a
        sentence: silence there reads as a missing feature.
      */}
      <section className="partner-profile" aria-labelledby="public-page">
        {hero && <Image unoptimized src={hero.url} alt="" width={240} height={168} />}
        <div>
          <h2
            id="public-page"
            className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
          >
            {place?.name || t('publicPageTitle')}
          </h2>

          {published.length > 0 ? (
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {published.map((listing) => (
                <Link key={listing.id} href={`/directory/${listing.slug}`} className={LINK}>
                  {published.length > 1 ? listing.name : t('viewListing')}
                </Link>
              ))}
            </p>
          ) : listings.length > 0 ? (
            <p className="text-ink-500 mt-3 text-sm">{t('notPublishedYet')}</p>
          ) : null}
        </div>
        {listings.length > 0 ? (
          <Link href="/partner/listing/details" className="partner-edit-link">
            {t('editDetails')}
          </Link>
        ) : null}
      </section>
      {place?.published && place.slug ? (
        <QrCodePanel
          listing={place}
          locale={locale}
          alternatives={places.filter(
            (other) => other.id !== place.id && other.published && other.slug && other.code,
          )}
        />
      ) : null}
    </>
  )
}
