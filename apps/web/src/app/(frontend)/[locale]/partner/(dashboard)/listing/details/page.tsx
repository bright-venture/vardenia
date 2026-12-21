import type { Metadata } from 'next'
import { inPlace, placeIds, placeListings } from '../../../../../../../lib/partner-place'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  dataLocale,
  dirFor,
  isLocale,
  type Locale,
} from '@vardenia/i18n'
import { Link } from '../../../../../../../i18n/routing'
import { currentOwner, ownerClosures } from '../../../../../../../lib/session'
import { beirutCalendarDayLabel } from '../../../../../../../lib/beirut'
import { ClosedDates } from '../../../../../../../components/ClosedDates'
import { ListingPhotos } from '../../../../../../../components/partner/ListingPhotos'
import { ownerListingPhotos } from '../../../../../../../lib/partner-listing-photos'
import { ownerEditableListings } from '../../../../../../../lib/partner-listing-details'
import { LINK } from '../../../../../../../components/formStyles'
import { ListingDetailsForm } from '../../../../../../../components/partner/ListingDetailsForm'

/**
 * Where a partner edits what their listing says (Task 12a, 21 November 2026),
 * at /partner/listing/details, under the Listing tab (which stays lit here)
 * and reached from the listing page's "Edit listing details" link.
 *
 * The words, contact details, address and map link, amenities and payments,
 * and per kind of place the hotel facilities, the guest house's stay prices
 * and features, or the restaurant's seating areas.
 *
 * Read on the server with access overridden but limited to the partner's own
 * listings (lib/partner-listing-details); written from the browser through
 * Payload's REST update on `businesses`, where access and
 * hooks/guardPartnerListingWrite check the listing and every key again. One
 * section per listing, stacked, as the rest of the dashboard does.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partnerDetails' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function PartnerDetailsPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const owner = await currentOwner()
  if (!owner) notFound()

  const t = await getTranslations('partnerDetails')
  const [allListings, names, allClosures, partner, allPhotos, places] = await Promise.all([
    ownerEditableListings(locale),
    placeListings(),
    ownerClosures(),
    getTranslations('partner'),
    ownerListingPhotos(),
    placeIds(),
  ])
  // The chosen place only (lib/partner-place), for an owner with several.
  const listings = inPlace(allListings, places)
  const photos = inPlace(allPhotos, places)
  const keep = new Set(places.map(String))
  const closures = allClosures.filter((closure) => keep.has(String(closure.business)))
  const day = (date: string) => beirutCalendarDayLabel(date, dataLocale(locale as Locale))
  const offDefault = dataLocale(locale) !== DEFAULT_LOCALE
  // The name in this language may be empty; the dashboard's own name is not.
  const nameOf = (id: number, local: string) =>
    local || names.find((listing) => listing.id === id)?.name || ''

  return (
    <section className="partner-tools partner-details">
      <h1>{t('title')}</h1>
      <p className="text-sm">
        <Link href="/partner/listing" className={LINK}>
          {t('backToListing')}
        </Link>
      </p>
      <p className="text-ink-500 mt-2 text-sm">{t('intro')}</p>
      <p className="text-ink-500 mt-1 text-sm">
        {t('editingLanguage', { language: LOCALE_META[locale].nativeLabel })}
      </p>

      {listings.length > 0 && (
        <nav className="partner-shortcuts" aria-label={t('jump')}>
          {photos.length > 0 && <a href="#partner-photos">{t('photosTitle')}</a>}
          <a href="#partner-info">{partner('editDetails')}</a>
          <a href="#closed-dates">{partner('closedTitle')}</a>
        </nav>
      )}

      {/* Photos first (9 December 2026): what a guest sees before anything
          else, and each change saves on its own, apart from the form below. */}
      <div id="partner-photos">
        {photos.map((listing) => (
          <ListingPhotos key={listing.id} listing={listing} showName={photos.length > 1} />
        ))}
      </div>
      <div id="partner-info">
        {listings.length === 0 ? (
          <p className="text-ink-500 mt-6 text-sm">{t('none')}</p>
        ) : (
          listings.map((listing) => (
            <ListingDetailsForm
              key={listing.id}
              locale={locale}
              dir={dirFor(locale)}
              showName={listings.length > 1}
              listing={{
                id: listing.id,
                name: nameOf(listing.id, listing.name),
                kinds: listing.kinds,
                descriptionEditable: listing.descriptionEditable,
                // Off the default language, the name goes with every change
                // (lib/partner-listing-edit PatchOptions).
                requiredName: offDefault
                  ? listing.requiredName || nameOf(listing.id, listing.name) || null
                  : null,
                magazine: listing.magazine,
                initial: listing.initial,
              }}
            />
          ))
        )}
      </div>
      {/*
        Holidays and one-off closures (moved here from Business profile on 9
        December 2026): right after the details form, whose opening hours are
        the weekly pattern, so every "when are we open" setting is on one page.
        Its own form, so it cannot sit inside the details form. The dates are
        formatted on the server: they are Beirut calendar days, and a browser's
        own timezone must never get a vote on which day a venue said it was
        closed.
      */}
      <ClosedDates
        bookable={
          listings.length === 0 || listings.some((listing) => listing.kinds.canBook !== false)
        }
        listings={names.map((listing) => ({ id: listing.id, name: listing.name }))}
        closures={closures.map((closure) => ({
          id: closure.id,
          business: closure.business,
          label:
            closure.startsOn === closure.endsOn
              ? day(closure.startsOn)
              : partner('closedRange', { from: day(closure.startsOn), to: day(closure.endsOn) }),
          note: closure.note,
          bookings: closure.bookings,
        }))}
      />
    </section>
  )
}
