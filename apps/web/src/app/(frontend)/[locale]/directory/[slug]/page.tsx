import { isReviewListing } from '../../../../../lib/review-listing'
import { ResilientPhoto } from '../../../../../components/ui/ResilientPhoto'
import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ListingCarousel } from '../../../../../components/ListingCarousel'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { can, canTakeBookings, hasBookingComingSoon, tierOf } from '@vardenia/core'
import { DEFAULT_LOCALE, dataLocale, isLocale, type Locale } from '@vardenia/i18n'
import {
  findListingBySlug,
  findAllListingSlugs,
  findRelatedListings,
} from '../../../../../lib/listings'
import {
  isSeedTitleArt,
  resolveGallery,
  resolvePhotograph,
  type MediaField,
} from '../../../../../lib/media'
import { emSherifPhoto, emSherifProfile } from '../../../../../lib/em-sherif'
import { hiddenPages } from '../../../../../lib/hidden-pages'
import { buildMetadata } from '../../../../../lib/seo'
import { listingSchema } from '../../../../../lib/structured-data'
import { resolveRules, type BookingRules } from '../../../../../lib/availability'
import { JsonLd } from '../../../../../components/JsonLd'
import {
  amenityLabel,
  categoryLabel,
  placeLabel,
  subcategoryLabel,
} from '../../../../../lib/labels'
import { isOpenNow } from '../../../../../lib/hours'
import { Link } from '../../../../../i18n/routing'
import { ActionBar } from '../../../../../components/ActionBar'
import { SHOW_LOCATION } from '../../../../../lib/location-display'
import { hasMapTarget, mapsLink } from '../../../../../lib/maps-link'
import { Coordinates } from '../../../../../components/journey/Coordinates'
import { SaveButton } from '../../../../../components/SaveButton'
import { BookingPanel } from '../../../../../components/BookingPanel'
import { isWholeProperty, stayConfigOf, stayFormRules } from '../../../../../lib/stay-booking'
import { RoomsSection } from '../../../../../components/rooms/RoomsSection'
import { listingRoomTypes } from '../../../../../lib/room-display'
import { bookingFormModel } from '../../../../../lib/booking-form'
import { canHaveRoomTypes } from '@vardenia/core'
import { OpeningHoursTable } from '../../../../../components/OpeningHoursTable'
import { ListingGrid } from '../../../../../components/ListingGrid'
import { ScanArrival } from '../../../../../components/ScanArrival'
import { englishListingSummary, listingSummary } from '../../../../../lib/plain-text'
import { ReviewForm } from '../../../../../components/ReviewForm'
import type { PaymentsAccepted } from '../../../../../components/BookingPanel'
import { Eyebrow, Stars } from '../../../../../components/ui'
import { listingReviews, reviewHighlights, SCORE_MIN_REVIEWS } from '../../../../../lib/reviews'
import { listingAnswerHours } from '../../../../../lib/answer-time'
import { ListingExtras } from '../../../../../components/listing/ListingExtras'
import { bookingExtrasOf } from '../../../../../lib/listing-public'

/**
 * The listing page. Every printed QR code in the magazine lands here, which
 * makes it the highest-consequence page in the product: if it is slow, ugly or
 * broken, that is what the reader associates with the brand and with the
 * advertiser who paid for the placement.
 *
 * # Why it opens on a photograph with the name on it
 *
 * The commissioned design puts the title over a full-height picture rather than
 * under a banner, and for this page in particular that is worth more than it
 * looks. A reader who scanned a code in a hotel lobby has never seen the site
 * before, has no idea what Vardenia is, and gave up on us at the first screen or
 * not at all. A name set large over the place itself says what this is without a
 * sentence of explanation.
 *
 * It has to work with no photograph too, and today most of the catalogue has
 * none - see `Masthead` below.
 *
 * # The QR arrival notice, and why it is a client component
 *
 * The design shows a gold notice for readers arriving from a scan, keyed off
 * `?via=qr`. It is built - see components/ScanArrival - and the constraint that
 * shaped it is worth keeping written down: reading `searchParams` here would
 * make the route dynamic and undo `generateStaticParams` below, so the most
 * important page in the product would pay two database round trips per view.
 * The parameter is read in the browser instead, inside a Suspense boundary, and
 * the page stays prerendered. `/g/[code]` puts it there; see lib/qr-destination.
 */

// Cached for an hour and regenerated in the background. See magazine/page.tsx.
export const revalidate = 3600

interface Params {
  params: Promise<{ locale: string; slug: string }>
}

/**
 * Prerender every known slug, in English only.
 *
 * Without this the route has no static params, so Next serves it fully dynamic:
 * the response carried "Cache-Control: no-store" and every single request paid
 * for the database round trips. With it, pages are built once and then served
 * from cache, refreshed by the revalidate window above.
 *
 * `dynamicParams` stays at its default of true, so a slug created after the
 * build still renders on demand rather than 404ing - it just misses the cache
 * the first time.
 *
 * # Why English only
 *
 * This said "at both locales" when there were two. There are ten now, and it
 * built every listing in all of them: 12,770 pages for 1,277 listings in
 * September 2026, each with its own database reads, on every deploy - growing
 * by ten pages for every listing imported.
 *
 * English is the one worth building ahead. It is where every printed code
 * lands - lib/qr-destination sends `/directory/<slug>`, unprefixed - and
 * nothing redirects a reader to another language, because `localeDetection`
 * is off in i18n/routing. The other nine are reached only by somebody choosing
 * a language, and they render on that first request and are then cached on
 * the same hourly window as the English build. The first reader of a listing in
 * Bengali waits for one render; nobody scanning a code ever does.
 *
 * `DEFAULT_LOCALE` rather than 'en', so this follows if the default changes.
 */
export async function generateStaticParams() {
  const slugs = await findAllListingSlugs()
  return slugs.map((slug) => ({ locale: DEFAULT_LOCALE, slug }))
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params
  if (!isLocale(locale)) return {}

  const listing = await findListingBySlug(slug, locale)
  if (!listing) return {}

  const editorial = emSherifProfile(listing, locale)
  return buildMetadata({
    seo: isReviewListing(listing) ? { ...listing.seo, noIndex: true } : listing.seo,
    title: editorial?.title ?? listing.name,
    // The tagline when there is one, else the opening of the description: the
    // October cleaning emptied every tagline (lib/plain-text).
    description:
      editorial?.description ??
      (locale === 'en'
        ? englishListingSummary(listing, categoryLabel(listing.category, locale))
        : listingSummary(listing)),
    fallbackImage: editorial
      ? emSherifPhoto(listing.heroImage as MediaField)
      : (listing.heroImage as MediaField),
    path: `/directory/${slug}`,
    locale,
  })
}

export default async function ListingPage({ params }: Params) {
  const { locale, slug } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const listing = await findListingBySlug(slug, locale)
  if (!listing) notFound()

  const t = await getTranslations('directory')
  const tReview = await getTranslations('review')
  /**
   * A real photograph, or nothing.
   *
   * `resolvePhotograph` rather than `resolveImage`, and the difference decides
   * what this page looks like for most of the catalogue. Every imported listing
   * points at one shared stand-in image, so a hero that simply rendered
   * `heroImage` would open 308 different places on the same picture at full
   * bleed - which is a worse lie the larger you draw it. Without one, the
   * masthead falls back to the flat navy ground and shortens. See lib/media.
   */
  const editorial = emSherifProfile(listing, locale)
  const photo = editorial
    ? emSherifPhoto(listing.heroImage as MediaField)
    : (listing.heroImage as MediaField)
  const hero = resolvePhotograph(photo, 'hero')
  // Gallery size is what a listing tier actually buys. TIER_CAPABILITIES has
  // described this since the beginning and nothing read it, so every listing -
  // including free ones - showed all 40 images a partner pays for.
  const gallery = resolveGallery(
    listing.gallery as never,
    can(tierOf(listing.tier), 'galleryLimit'),
  )
  const place = placeLabel(listing.governorate, listing.city, locale as Locale)
  // The area, the address and both map links follow the switch; see
  // lib/location-display. `place` is still computed for the related listings.
  // Blank counts as none: spaces alone must not draw an empty address row.
  const linkToDining = editorial && !(await hiddenPages()).includes('eat-and-drink')
  const streetAddress = editorial?.streetAddress ?? listing.address
  const address = SHOW_LOCATION ? streetAddress?.trim() || null : null
  // For this branch link to the restaurant's own hours until the catalog is reconciled.
  const publicHours = editorial ? null : listing.openingHours
  const open = isOpenNow(publicHours as never)

  const point =
    !editorial && Array.isArray(listing.location) ? (listing.location as [number, number]) : null

  /**
   * The Google rating, if somebody has looked it up.
   *
   * Read straight off the listing rather than fetched, because it is one number
   * on the business and not a collection of reviews. It is deliberately absent
   * from the structured data below - see lib/structured-data.
   */

  /**
   * Whether there is anything to put beside the description.
   *
   * `resolveRules` rather than `listing.booking?.enabled`, because that function
   * is where "missing means off" is decided and BookingPanel asks it the same
   * question. Calling the same helper is not a second opinion; reimplementing
   * the check here would be.
   *
   * It decides the shape of the page, not just its contents. Declaring a 360px
   * sidebar and then rendering nothing into it would narrow the main column on
   * every listing that does not take bookings - which is most of them - in
   * exchange for a column of white space.
   */
  const subcategories = Array.isArray(listing.subcategories)
    ? (listing.subcategories as string[])
    : []
  // Booking is open only for the kinds that book today (core
  // isBookableSubcategory): an activity whose switch was left on shows no form,
  // since the request would be refused anyway (lib/booking-service).
  const bookable =
    resolveRules(listing.booking as BookingRules | null).enabled && canTakeBookings(subcategories)
  // Activities and Guided Tours: listed, booking coming soon (25 November 2026).
  const bookingSoon = hasBookingComingSoon(subcategories)
  const tSoon = await getTranslations('comingSoon')
  const amenities = Array.isArray(listing.amenities) ? (listing.amenities as string[]) : []
  const hours = Array.isArray(publicHours) ? publicHours : []

  /** Whether the ruled fact table has any rows, and whether it exists at all. */
  const hasRows = Boolean(address) || subcategories.length > 0
  const hasFacts = hasRows || hours.length > 0

  /**
   * The menu, when a file is attached. It is a PDF or a photo in the media
   * collection, opened in a new tab rather than embedded - a PDF cannot be shown
   * inline reliably and a menu photo is large. `depth: 2` on the fetch means the
   * upload is populated, so its URL is on the document here.
   */
  const menu = listing.menu
  const menuHref =
    menu && typeof menu === 'object' && typeof (menu as { url?: unknown }).url === 'string'
      ? (menu as { url: string }).url
      : null

  /**
   * Real rooms, for a hotel with room types (17 November 2026).
   * When there are any, they replace the simple room labels and the stay form:
   * the guest picks dates and rooms in the list, and the sidebar points there.
   */
  const realRooms =
    bookable &&
    canHaveRoomTypes((listing as { subcategories?: string[] | null }).subcategories ?? [])
      ? await listingRoomTypes(listing.id, locale as Locale)
      : []
  const stayRules = (listing.booking ?? {}) as BookingRules & {
    checkInTime?: string | null
    checkOutTime?: string | null
    autoConfirm?: boolean | null
  }
  const stayModel = bookingFormModel(stayRules)

  const tRooms = await getTranslations('rooms')

  const reviews = await listingReviews(listing.id)
  const highlights = reviewHighlights(reviews.reviews)

  // Only worth asking for a listing that takes requests and answers them by
  // hand; an automatic confirmation has no wait to describe.
  const answerHours =
    bookable && (listing.booking as { autoConfirm?: boolean } | null)?.autoConfirm !== true
      ? await listingAnswerHours(listing.id)
      : null

  const related = await findRelatedListings({
    locale,
    listing: {
      id: listing.id,
      category: listing.category,
      location: listing.location,
      city: listing.city,
      governorate: listing.governorate,
    },
  })
  // "Nearby" only when it is true of at least one of them: a listing alone in
  // its region still gets three suggestions, but not the word.
  const anyNear = related.some((entry) => entry.nearby.near)

  const schema = listingSchema(
    {
      ...listing,
      address: streetAddress,
      location: point,
      openingHours: publicHours,
      heroImage: photo,
    },
    locale,
  )
  const restaurantSchema = editorial
    ? {
        ...schema,
        '@type': 'Restaurant',
        name: editorial.name,
        description: editorial.description,
        servesCuisine: 'Lebanese',
        hasMenu: editorial.menuUrl,
      }
    : schema

  return (
    <main>
      <article className="vd-listing">
        {/* Invisible to readers, read by search engines. See lib/structured-data. */}
        <JsonLd data={restaurantSchema} />

        {/*
          Bookable listings open on a split top (designer, 29 Nov 2026): the
          photograph on the left; the name, the facts and the booking panel on
          the right, so booking is obvious instead of tucked under the fold.
          Listings that take no bookings keep the full-bleed navy header.
        */}
        <header
          data-has-photograph={Boolean(hero)}
          data-title-art={isSeedTitleArt(photo) || undefined}
          data-split={bookable || undefined}
          className={
            bookable
              ? 'vd-listing-top bg-surface-base relative isolate'
              : 'bg-cedar-900 relative isolate flex flex-col justify-end overflow-hidden'
          }
        >
          <div
            className={
              bookable
                ? 'mx-auto grid w-full max-w-6xl items-start gap-10 px-6 pb-14 pt-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-14'
                : 'contents'
            }
          >
            {/*
          `alt=""` and aria-hidden together: this is the ground the name sits on
          rather than content, and a description of it read out before the
          heading tells a screen reader nothing it needs. `priority` because it
          is the whole first screen.

          The navy stays declared on the element above, so a listing with no
          photograph - most of them, today - gets a flat brand ground rather
          than ivory type on white. That is the difference between a page that
          looks unfinished and one that looks plain.
        */}
            {hero && bookable ? (
              <figure className="vd-listing-top-photo bg-surface-sunken relative overflow-hidden">
                {/* Designer, 29 Nov 2026: shorter, and a carousel of the hero and
                  the gallery, so the booking is in view without scrolling. */}
                <ListingCarousel
                  images={[
                    { src: hero.src, alt: editorial?.name ?? listing.name },
                    ...gallery.filter((image) => image.src !== hero.src).slice(0, 11),
                  ]}
                  prevLabel={tRooms('prev')}
                  nextLabel={tRooms('next')}
                />
              </figure>
            ) : hero ? (
              <>
                <Image
                  data-vd-photo
                  src={hero.src}
                  alt=""
                  aria-hidden
                  fill
                  priority
                  sizes="100vw"
                  className="-z-10 object-cover"
                />
                <div
                  aria-hidden
                  className="from-cedar-900 via-cedar-900/70 to-cedar-900/30 absolute inset-0 -z-10 bg-gradient-to-t"
                />
              </>
            ) : null}

            {/*
          Shorter without a photograph. 70svh of empty navy is a wall between
          the reader and the listing; the same block at 40 reads as a masthead.
        */}
            <div
              className={
                bookable
                  ? 'vd-listing-top-copy flex min-w-0 flex-col'
                  : `mx-auto flex w-full max-w-6xl flex-col justify-end px-6 ${
                      hero ? 'min-h-[70svh] pb-12 pt-24 sm:pb-16' : 'pb-12 pt-14'
                    }`
              }
            >
              {/*
            Back to the directory, above the name.

            A reader who arrived from a printed code has no history to go back
            through - the scan is the first page in the tab - so the browser's
            own back button does nothing for them. This is the only way off the
            page other than the suggestions at the foot.
          */}
              <Link
                href={linkToDining ? '/eat-and-drink' : '/directory'}
                className="text-cedar-100/70 hover:text-surface-base mb-8 inline-flex w-fit items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] transition-colors"
              >
                <span aria-hidden className="rtl:-scale-x-100">
                  &larr;
                </span>
                {linkToDining ? 'Eat & Drink' : t('title')}
              </Link>

              {/*
            The one moment the paper and the site meet.

            Wrapped in Suspense because it reads the query string on the client:
            in a statically rendered route Next requires that, renders the
            fallback into the prerendered HTML and fills it in afterwards, which
            is what lets this page stay cached. `null` as the fallback, so a
            reader who did not scan anything never sees a placeholder.
          */}
              <Suspense fallback={null}>
                <ScanArrival />
              </Suspense>

              <Eyebrow inverse={!bookable}>
                {[categoryLabel(listing.category, locale as Locale), SHOW_LOCATION ? place : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Eyebrow>

              {/* `dir="auto"` rather than a fixed direction, on every field that
              holds text somebody typed into the admin.

              Payload falls back to English when a listing has no Arabic yet, and
              today none of them do - so the Arabic page shows English text in an
              RTL paragraph, which moves its full stop to the left edge. A fixed
              `ltr` would fix that and then break the day the field is actually
              translated. `auto` asks the browser to decide per field from the
              first strong character, which is right in both states and during
              the long middle where some listings are translated and some are
              not. */}
              <h1
                dir="auto"
                className="text-surface-base mt-4 text-[clamp(2.5rem,7vw,5rem)] leading-[1.02]"
              >
                {editorial?.name ?? listing.name}
              </h1>
              {editorial && (
                <p className="text-surface-base mt-4 max-w-prose text-lg leading-relaxed">
                  {editorial.intro}
                </p>
              )}
              {point && <Coordinates place={{ lat: point[1], lon: point[0] }} enabled />}

              <div className="text-cedar-100/80 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                {/*
              A dot and a word, per the design. `state.success` rather than a
              brand colour: "open" is a status, and it should stay green if the
              brand ever stops being - the brand ground is navy now.

              The dot is aria-hidden because the word beside it already says
              it. Colour is never the only signal here.
            */}
                {open !== null && realRooms.length === 0 ? (
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden
                      className={`h-1.5 w-1.5 rounded-full ${
                        open ? 'bg-state-success' : 'bg-cedar-100/50'
                      }`}
                    />
                    {open ? t('openNow') : t('closedNow')}
                  </span>
                ) : null}

                {/*
              No "Verified by Vardenia" here: every listing is visited and
              checked before it appears (the owner's rule since 9 November
              2026), so marking one would suggest the others are not.
            */}

                {/*
              The reviews, as a link down to them. The average only once there
              are enough reviews to mean something; before that, the count.
            */}
                {reviews.count > 0 ? (
                  <a
                    href="#reviews"
                    className="hover:text-surface-base inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:underline"
                  >
                    {reviews.average !== null && reviews.count >= SCORE_MIN_REVIEWS ? (
                      <>
                        <span aria-hidden className="text-gold-300">
                          ★
                        </span>
                        <span className="font-mono tabular-nums">
                          {reviews.average.toLocaleString(dataLocale(locale as Locale), {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </span>
                        <span aria-hidden>·</span>
                      </>
                    ) : null}
                    {tReview('count', { count: reviews.count })}
                  </a>
                ) : null}
              </div>
              {bookable ? (
                <div className="vd-listing-top-booking mt-8">
                  <BookingPanel
                    businessId={listing.id}
                    rules={
                      // A guest house books whole nights, at least its minimum,
                      // up to its guest cap (lib/stay-booking, Task 6).
                      (isWholeProperty(listing)
                        ? stayFormRules(
                            listing.booking as BookingRules | null,
                            stayConfigOf(listing),
                          )
                        : listing.booking) as never
                    }
                    locale={locale as Locale}
                    venue={listing.name}
                    payments={(listing as { payments?: PaymentsAccepted | null }).payments}
                    answerHours={answerHours}
                    roomsOnPage={realRooms.length > 0}
                    extras={bookingExtrasOf(listing)}
                  />
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <div className="vd-listing-details mx-auto grid max-w-6xl gap-14 px-6 py-14 sm:py-20">
          <div className="min-w-0 max-w-3xl">
            {bookingSoon ? (
              <p className="vd-booking-soon border-gold-300 bg-surface-raised text-ink-700 mb-8 border-s-2 px-4 py-3 text-sm">
                <span className="vd-soon-badge !ms-0 me-3">{tSoon('label')}</span>
                {tSoon('bookingNote')}
              </p>
            ) : null}
            {/*
            The tagline set as display type, which is the design's call and a
            good one: it is one line saying what the place is, and at body size
            it reads as a caption nobody stops for. It is also the only prose
            most listings have.
          */}
            {listing.tagline ? (
              <p dir="auto" className="font-display text-ink-700 text-2xl leading-snug lg:text-3xl">
                {listing.tagline}
              </p>
            ) : null}

            {/* Directions sit beside Save (always), only while locations are
              shown (lib/location-display) and only when the listing has a
              point, a map link or an address to send the reader to. */}
            <div className={`flex flex-wrap items-center gap-3 ${listing.tagline ? 'mt-10' : ''}`}>
              {SHOW_LOCATION &&
              hasMapTarget({ coordinates: point, mapUrl: listing.mapUrl, address }) ? (
                <ActionBar
                  name={listing.name ?? ''}
                  address={address}
                  place={place}
                  coordinates={point}
                  mapUrl={listing.mapUrl}
                />
              ) : null}
              <SaveButton slug={slug} variant="button" />
            </div>

            {/*
            What guests say, where the reader is deciding rather than at the
            foot of the page. Two lines from the best recent reviews, each a
            <q> so the quote marks follow the page's language; the full list,
            good and bad, is below and one link away.
          */}
            {highlights.length > 0 ? (
              <section className="mt-10" aria-labelledby="guests-say">
                <h2
                  id="guests-say"
                  className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]"
                >
                  {tReview('guestsSay')}
                </h2>
                <ul className="mt-4 grid gap-5 sm:grid-cols-2">
                  {highlights.map((highlight) => (
                    <li key={highlight.id} className="border-gold-700/40 border-s-2 ps-4">
                      <q dir="auto" className="text-ink-900 leading-relaxed">
                        {highlight.quote}
                      </q>
                      <p className="text-ink-500 mt-2 flex items-center gap-2 text-xs">
                        <span>{highlight.authorName}</span>
                        <Stars rating={highlight.rating} />
                      </p>
                    </li>
                  ))}
                </ul>
                <a
                  href="#reviews"
                  className="text-gold-700 hover:text-ink-900 mt-4 inline-block text-sm underline underline-offset-4"
                >
                  {tReview('readAll', { count: reviews.count })}
                </a>
              </section>
            ) : null}

            {/*
            The facts, as a ruled table rather than a sidebar.

            Address and hours are what somebody standing outside the place needs,
            and in the old layout they were in a right-hand column that falls
            below the entire description on a phone. A reader on the pavement had
            to scroll past everything to find the address. Hairline rows put them
            directly under the name instead, which is also how a listing reads in
            print.
          */}
            {/*
            The rule at the top belongs to the block, not to the first row, so
            it is only drawn when there is something under it. A listing with no
            address or type - and there are some - would otherwise get a
            stray line across the page.
          */}
            <div className={hasFacts ? 'border-ink-100 mt-12 border-t' : undefined}>
              {hasRows ? (
                <dl>
                  {address ? (
                    <Row label={t('address')}>
                      <p className="whitespace-pre-line">{address}</p>
                      <a
                        className="text-gold-700 hover:text-ink-900 mt-2 inline-block underline underline-offset-4"
                        href={mapsLink({
                          name: listing.name ?? '',
                          address,
                          place,
                          coordinates: point,
                          mapUrl: listing.mapUrl,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t('viewOnMap')}
                      </a>
                    </Row>
                  ) : null}

                  {editorial && (
                    <>
                      <Row label="Cuisine">Lebanese</Row>
                      <Row label="Plan your visit">
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          <a className="underline underline-offset-4" href={editorial.menuUrl}>
                            Read the Beirut menu
                          </a>
                          <a className="underline underline-offset-4" href={editorial.hoursUrl}>
                            Check service hours with Em Sherif
                          </a>
                        </div>
                      </Row>
                    </>
                  )}
                  {subcategories.length > 0 ? (
                    <Row label={t('type')}>
                      {subcategories
                        .map((sub) => subcategoryLabel(sub, locale as Locale))
                        .join(' · ')}
                    </Row>
                  ) : null}
                </dl>
              ) : null}

              {/*
            Hours, as a disclosure, and outside the list above rather than in it.

            Two reasons, and the second is the one that decided it. It costs no
            JavaScript because it is a `<details>` - the design's version is
            React state, which would make this the only client component on an
            otherwise static page for the sake of one toggle. And a `<details>`
            cannot go inside a `<dl>`: the list may only hold `dt`/`dd` pairs, or
            `div`s that hold them. Rendered as a sibling it looks like another
            row and is valid markup, which the alternative was not.

            Collapsed because seven rows of times is the largest block on the
            page, and the urgent half of the question - open or not - is already
            answered beside the name.
          */}
              {/* A hotel with room types gives check-in and check-out, not
                  opening hours (17 November 2026). */}
              {realRooms.length > 0 ? (
                <div className="border-ink-100 grid gap-1 border-b py-5 sm:grid-cols-[180px_1fr] sm:gap-4">
                  <span className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">
                    {tRooms('checkInOut')}
                  </span>
                  <span className="text-ink-900 text-sm" dir="auto">
                    {tRooms('times', {
                      in: stayRules.checkInTime || '15:00',
                      out: stayRules.checkOutTime || '11:00',
                    })}
                  </span>
                </div>
              ) : hours.length > 0 ? (
                <details className="border-ink-100 group border-b py-5">
                  <summary className="flex cursor-pointer list-none items-center gap-4 sm:grid sm:grid-cols-[180px_1fr]">
                    <span className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">
                      {t('openingHours')}
                    </span>
                    <span className="text-ink-700 ms-auto text-sm sm:ms-0">
                      {t('showWeek')}
                      <span
                        aria-hidden
                        className="text-ink-500 ms-2 inline-block transition-transform group-open:rotate-180"
                      >
                        &#9662;
                      </span>
                    </span>
                  </summary>
                  <div className="mt-4 sm:ps-[180px]">
                    <OpeningHoursTable hours={hours as never} />
                  </div>
                </details>
              ) : null}
            </div>

            {/*
            Square chips, matching every other control on the site since the
            2026 design. They are a list because that is what they are - a
            screen reader saying "list, 6 items" before reading them is how
            somebody knows how long it is.
          */}
            {amenities.length > 0 ? (
              <ul className="mt-10 flex flex-wrap gap-2">
                {amenities.map((amenity) => (
                  <li
                    key={amenity}
                    className="border-ink-100 text-ink-700 rounded-md border px-3 py-1.5 text-xs"
                  >
                    {amenityLabel(amenity, locale as Locale)}
                  </li>
                ))}
              </ul>
            ) : null}

            {/* Contact links, hotel facilities, guest house stay and features, restaurant seating areas. */}
            <ListingExtras listing={listing} locale={locale as Locale} />

            {listing.description ? (
              <div dir="auto" className="prose-vardenia mt-14 max-w-2xl">
                <RichText data={listing.description as never} />
              </div>
            ) : null}

            {/*
            Rooms, for a stay. The types the listing offers, with the venue's own
            note beside each - the same set a guest picks from in the booking
            form, shown here so they can weigh the options before opening it.
          */}
            {realRooms.length > 0 ? (
              <RoomsSection
                businessId={listing.id}
                rooms={realRooms}
                locale={locale as Locale}
                earliestDate={stayModel.earliestDate}
                latestDate={stayModel.latestDate}
                checkInTime={stayRules.checkInTime || '15:00'}
                checkOutTime={stayRules.checkOutTime || '11:00'}
                autoConfirm={stayRules.autoConfirm === true}
              />
            ) : null}

            {/* The menu, as a link to the file. Restaurants and cafes keep one as a
              PDF or a photo; it opens in a new tab. */}
            {menuHref ? (
              <section className="mt-14">
                <h2 className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">
                  {t('menu')}
                </h2>
                <a
                  href={menuHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border-ink-100 text-ink-900 hover:bg-surface-raised mt-4 inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors"
                >
                  {t('viewMenu')}
                  <span aria-hidden>&#8599;</span>
                </a>
              </section>
            ) : null}

            {gallery.length > 0 ? (
              <section className="mt-16">
                <h2 className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">
                  {t('gallery')}
                </h2>
                <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
                  {gallery.map((image) => (
                    <div key={image.src} className="bg-surface-sunken relative aspect-[4/3]">
                      <ResilientPhoto
                        src={image.src}
                        alt={image.alt}
                        sizes="(max-width: 768px) 50vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/*
            Guest reviews: the average and the latest few, then the form. Distinct
            from the Google rating in the header - that is another site's number,
            this is Vardenia's own guests, and only from people who completed a
            booking here. Written reviews arrive pending and show once approved.
          */}
            {/* `id` so a guest's account page can link a finished booking straight
              to the form, rather than to the top of a long page. */}
            <section id="reviews" className="mt-16 scroll-mt-24">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h2 className="text-ink-900 text-2xl">{tReview('sectionTitle')}</h2>
                {reviews.average !== null ? (
                  <span className="flex items-center gap-2">
                    <Stars rating={reviews.average} />
                    <span className="text-ink-500 text-sm">
                      {tReview('count', { count: reviews.count })}
                    </span>
                  </span>
                ) : null}
              </div>

              {reviews.reviews.length > 0 ? (
                <ul className="mt-6 space-y-6">
                  {reviews.reviews.map((r) => (
                    <li key={r.id} className="border-ink-100 border-t pt-5">
                      <div className="flex items-center gap-3">
                        <Stars rating={r.rating} />
                        <span className="text-ink-900 text-sm font-medium">{r.authorName}</span>
                      </div>
                      {r.title ? <p className="text-ink-900 mt-2 font-medium">{r.title}</p> : null}
                      <p
                        dir="auto"
                        className="text-ink-700 mt-1 whitespace-pre-line text-sm leading-relaxed"
                      >
                        {r.body}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-500 mt-4 text-sm">{tReview('none')}</p>
              )}

              <ReviewForm businessId={listing.id} locale={locale as Locale} />
            </section>
          </div>

          {/* The booking panel moved to the top, beside the photograph
              (designer, 29 Nov 2026). One copy only, so `#book` stays unique. */}
        </div>

        {/*
        Somewhere to go next.

        This is the only page on the site most readers will ever see - they
        scanned a code, they landed here, and the browser has no history to go
        back through. Three more places is the difference between a visit of one
        page and a visit of two.
      */}
        {related.length > 0 ? (
          <section className="bg-surface-raised border-ink-100 border-t">
            <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
              {anyNear ? <Eyebrow>{t('nearby')}</Eyebrow> : null}
              <h2
                className={
                  anyNear
                    ? 'text-ink-900 mt-3 text-3xl sm:text-4xl'
                    : 'text-ink-900 text-3xl sm:text-4xl'
                }
              >
                {t('moreLikeThis')}
              </h2>
              <div className="mt-10">
                <ListingGrid
                  listings={related}
                  locale={locale}
                  kind="related"
                  distances={new Map(related.map((entry) => [entry.id, entry.nearby.km]))}
                  empty={t('resultCount', { count: 0 })}
                />
              </div>
            </div>
          </section>
        ) : null}

        {/*
        The one line that explains Vardenia to somebody who arrived by scanning
        a code and has read nothing else. Navy, because it is the brand
        speaking rather than the listing.
      */}
        <section className="bg-cedar-900">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 px-6 py-12">
            <p className="text-surface-base font-display max-w-xl text-xl leading-snug">
              {t('ctaBanner')}
            </p>
            {/*
            Gold outline on navy. The kit's ButtonLink has no variant for this -
            its outline is an ink hairline meant for the ivory ground, and would
            all but vanish here. Worth a variant when a second one appears; not
            worth widening the kit for one button.
          */}
            <Link
              href="/directory"
              className="border-gold-300 text-gold-300 hover:bg-gold-300 hover:text-cedar-900 inline-flex h-12 items-center rounded-md border px-6 text-sm font-semibold transition-colors"
            >
              {t('browse')}
            </Link>
          </div>
        </section>
      </article>
    </main>
  )
}

/**
 * One line of the spec table.
 *
 * A fixed label column on anything wider than a phone, so the values line up
 * and the table reads as a table. Below that the label sits above its value,
 * because 180px of label at 375px leaves 150px for an address.
 */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-ink-100 grid gap-1 border-b py-5 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">{label}</dt>
      <dd className="text-ink-700 text-sm leading-relaxed">{children}</dd>
    </div>
  )
}
