import '../partner.css'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { isLocale } from '@vardenia/i18n'
import { Link } from '../../../../../i18n/routing'
import { currentOwner, ownerListings } from '../../../../../lib/session'
import { SignOutButton } from '../../../../../components/SignOutButton'
import { PartnerMenu } from '../../../../../components/partner/PartnerMenu'
import { PartnerTabs } from '../../../../../components/PartnerTabs'
import { PlaceTabs } from '../../../../../components/PlaceTabs'
import { placeIds, placeListings, selectedPlaceId } from '../../../../../lib/partner-place'
import { ownsRestaurant } from '../../../../../lib/partner-listing-details'
import { listingsNeedingPhotos } from '../../../../../lib/partner-photos'
import { PhotosStep } from '../../../../../components/partner/PhotosStep'
import { PinReminder } from '../../../../../components/partner/PinReminder'
import { listingsNeedingPin } from '../../../../../lib/partner-pin'
import { getPayload } from 'payload'
import config from '../../../../../payload.config'
import { bookingTabs } from '../../../../../lib/partner-tabs'
import { ownerHasStatements } from '../../../../../lib/owner-statements'

export default async function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('partner')
  const owner = await currentOwner()

  /**
   * Signed out gets no chrome at all - each page below renders its own sign-in
   * prompt. A header reading "For partners" over an empty page, with tabs that
   * lead to two more empty pages, describes an account the reader does not have.
   */
  if (!owner) return children

  const [allListings, listings, selected, restaurant, photoGaps, hasStatements, pinGaps] =
    await Promise.all([
      ownerListings(),
      // The chosen place (lib/partner-place): the tabs below show only it.
      placeListings(),
      selectedPlaceId(),
      ownsRestaurant(),
      // Listings published without their photos (8 December 2026): the step
      // below asks for them. Never stops the dashboard if it fails.
      getPayload({ config })
        .then(async (payload) => listingsNeedingPhotos(payload, await placeIds()))
        .catch(() => []),
      // Keeps Statements for a place that cannot book but has statements.
      // Never stops the dashboard if it fails.
      placeIds()
        .then(ownerHasStatements)
        .catch(() => false),
      // Listings with no place on Google Maps yet (21 December 2026): the
      // reminder above the page. Never stops the dashboard if it fails.
      getPayload({ config })
        .then(async (payload) => listingsNeedingPin(payload, await placeIds()))
        .catch(() => []),
    ])

  const shown = bookingTabs(listings, { hasStatements })

  const nav = await getTranslations('nav')
  const venues = listings.map((listing) => listing.name).join(' · ')

  return (
    <main data-ui className="partner-workspace">
      <aside className="partner-rail" aria-label={t('eyebrow')}>
        <div className="partner-identity">
          <p>{t('eyebrow')}</p>
          {allListings.length > 1 ? (
            <PlaceTabs
              places={allListings.map(({ id, name }) => ({ id, name }))}
              selected={selected}
              label={t('places')}
            />
          ) : (
            <strong dir="auto">{venues || t('places')}</strong>
          )}
        </div>
        <PartnerMenu label={nav('menu')}>
          <PartnerTabs
            listing={t('tabListing')}
            scans={t('tabScans')}
            {...(shown.bookings ? { bookings: t('tabBookings') } : {})}
            {...(shown.statements ? { statements: t('tabStatements') } : {})}
            {...(listings.length > 0 ? { details: t('tabDetails') } : {})}
            {...(listings.some((listing) => listing.hasRooms) ? { rooms: t('tabRooms') } : {})}
            {...(restaurant ? { branches: t('tabBranches'), addOns: t('tabAddOns') } : {})}
          />

          <div className="partner-account">
            <span dir="ltr">{owner.email}</span>
            <SignOutButton collection="business-users" redirectTo="/partner/login" />
            <Link href="/directory">{t('backToSite')}</Link>
          </div>
        </PartnerMenu>
      </aside>
      <div className="partner-content">
        {owner.businessIds.length === 0 ? (
          <p role="status" className="mb-6">
            {t('noListings')}
          </p>
        ) : null}
        <PinReminder
          listings={pinGaps}
          title={t('pinReminderTitle')}
          text={
            pinGaps.length > 1
              ? t('pinReminderMany', { names: pinGaps.map((gap) => gap.name).join(', ') })
              : t('pinReminderOne', { name: pinGaps[0]?.name ?? '' })
          }
          action={t('pinReminderAction')}
        />
        {children}
      </div>
      <PhotosStep listings={photoGaps} locale={locale} />
    </main>
  )
}
