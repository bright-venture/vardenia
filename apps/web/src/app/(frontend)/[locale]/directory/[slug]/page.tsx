import { directoryCopy } from '../../../../../lib/directory-public'
import { nightlifePublicOf } from '../../../../../lib/nightlife-config'
import { isPreviewBusiness } from '../../../../../lib/review-listing'
import { ResilientPhoto } from '../../../../../components/ui/ResilientPhoto'
import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Image as ImageIcon } from 'lucide-react'
import { ListingTags } from '../../../../../components/listing/ListingTags'
import { BookingSlot } from '../../../../../components/listing/BookingSlot'
import { ListingMenu } from '../../../../../components/ListingMenu'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ListingCarousel } from '../../../../../components/ListingCarousel'
import { RichText } from '@payloadcms/richtext-lexical/react'
import {
  can,
  canTakeBookings,
  hasBookingComingSoon,
  tierOf,
  sectionForCategory,
  isComingSoonCategory,
} from '@vardenia/core'
import { DEFAULT_LOCALE, dataLocale, dirFor, isLocale, type Locale } from '@vardenia/i18n'
import {
  findListingBySlug,
  findAllListingSlugs,
  findNearHere,
  findRelatedListings,
} from '../../../../../lib/listings'
import {
  isSeedTitleArt,
  resolveGallery,
  resolvePhotograph,
  type MediaField,
} from '../../../../../lib/media'
import { emSherifPhoto, emSherifPhotos, emSherifProfile } from '../../../../../lib/em-sherif'
import { hiddenPages } from '../../../../../lib/hidden-pages'
import { buildMetadata } from '../../../../../lib/seo'
import { listingSchema } from '../../../../../lib/structured-data'
import { resolveRules, type BookingRules } from '../../../../../lib/availability'
import {
  BEIRUT_GUIDE_PATH,
  BYBLOS_GUIDE_PATH,
} from '../../../../../components/journey/destinations'
import { Breadcrumbs } from '../../../../../components/Breadcrumbs'
import { JsonLd } from '../../../../../components/JsonLd'
import {
  activityTypeLabel,
  amenityLabel,
  categoryLabel,
  websitePlaceLabel,
  sectionName,
  subcategoryLabel,
} from '../../../../../lib/labels'
import type { OpeningHour } from '../../../../../lib/hours'
import { OpenNow } from '../../../../../components/OpenNow'
import { Link } from '../../../../../i18n/routing'
import { ActionBar } from '../../../../../components/ActionBar'
import { ListingMap } from '../../../../../components/ListingMap'
import { SHOW_LOCATION } from '../../../../../lib/location-display'
import { hasMapTarget, mapsLink } from '../../../../../lib/maps-link'
import { SaveButton } from '../../../../../components/SaveButton'
import { BookingPanel } from '../../../../../components/BookingPanel'
import { isWholeProperty, stayConfigOf, stayFormRules } from '../../../../../lib/stay-booking'
import { RoomsSection } from '../../../../../components/rooms/RoomsSection'
import { listingRoomTypes } from '../../../../../lib/room-display'
import { bookingFormModel } from '../../../../../lib/booking-form'
import { canHaveRoomTypes, isRestaurantListing } from '@vardenia/core'
import { OpeningHoursTable } from '../../../../../components/OpeningHoursTable'
import { publicWeeklyHours } from '../../../../../lib/hours'
import { serviceTimesOf } from '../../../../../lib/visit-public'
import {
  ACTIVITY_TYPE_SLUGS,
  RETIRED_AMENITY_SLUGS,
  visitFieldsFor,
} from '@vardenia/core/attributes'
import { ListingGrid } from '../../../../../components/ListingGrid'
import { ScanArrival } from '../../../../../components/ScanArrival'
import {
  hasUnverifiedKind,
  listingArea,
  listingSearch,
  localizedListingSeo,
} from '../../../../../lib/listing-search'
import { ReviewForm } from '../../../../../components/ReviewForm'
import type { PaymentsAccepted } from '../../../../../components/BookingPanel'
import { Eyebrow, Stars } from '../../../../../components/ui'
import { listingReviews, reviewHighlights, SCORE_MIN_REVIEWS } from '../../../../../lib/reviews'
import { VisitNotes } from '../../../../../components/listing/VisitNotes'
import { listingAnswerHours } from '../../../../../lib/answer-time'
import { getPayload } from 'payload'
import config from '../../../../../payload.config'
import { closuresForListing } from '../../../../../lib/upcoming-closures'
import { beirutDate } from '../../../../../lib/beirut'
import { ClosedDatesNotice } from '../../../../../components/ClosedDatesNotice'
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

// Cached for a day and regenerated in the background. See magazine/page.tsx.
export const revalidate = 86400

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
  const preview = isPreviewBusiness(listing)
  const search = listingSearch(listing, locale)
  const seo = localizedListingSeo(listing.seo, locale)
  const photo = editorial
    ? emSherifPhoto(listing.heroImage as MediaField)
    : (listing.heroImage as MediaField)
  return buildMetadata({
    seo: preview ? { ...seo, noIndex: true } : seo,
    title: editorial?.title ?? (preview ? listing.name : search.title),
    description: editorial?.description ?? (preview ? undefined : search.description),
    fallbackImage: !isSeedTitleArt(photo) && resolvePhotograph(photo, 'og') ? photo : null,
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

  const copy = directoryCopy(slug, locale)
  const t = await getTranslations('directory')
  const tBrand = await getTranslations('brandPage')
  // A branch of a restaurant brand: "Part of <brand>", linking to the brand
  // page where the guest picks any branch (brands and branches PRD, step 3).
  const brandRef =
    listing.brand && typeof listing.brand === 'object'
      ? (listing.brand as { id?: unknown; name?: unknown; slug?: unknown })
      : null
  const brandLink =
    brandRef && typeof brandRef.slug === 'string' && brandRef.slug
      ? {
          name: String(brandRef.name ?? ''),
          slug: brandRef.slug,
          branches: (
            await (
              await getPayload({ config })
            ).count({
              collection: 'businesses',
              where: { brand: { equals: brandRef.id } },
              overrideAccess: false,
            })
          ).totalDocs,
        }
      : null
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
  const place = websitePlaceLabel(listing, locale as Locale)
  // The area, the address and both map links follow the switch; see
  // lib/location-display. `place` is still computed for the related listings.
  // Blank counts as none: spaces alone must not draw an empty address row.
  const hidden = await hiddenPages()
  const nav = await getTranslations('nav')
  const directory = hidden.includes('directory')
    ? undefined
    : { path: '/directory', name: nav('directory') }
  const section = sectionForCategory(listing.category)
  const parent =
    section &&
    !isComingSoonCategory(section.category) &&
    !hidden.some((key) => key === section.path)
      ? { path: `/${section.path}`, name: sectionName(section, locale) }
      : undefined
  // These guides are available only in English. Jbeil covers the wider district.
  const guide =
    locale !== 'en' || !SHOW_LOCATION || isPreviewBusiness(listing)
      ? null
      : listing.townSlug === 'jbeil'
        ? { href: BYBLOS_GUIDE_PATH, name: 'Byblos (Jbeil) travel guide' }
        : listing.region === 'beirut'
          ? { href: BEIRUT_GUIDE_PATH, name: 'Beirut travel guide' }
          : null
  const streetAddress = editorial?.streetAddress ?? listing.address
  const address = SHOW_LOCATION ? streetAddress?.trim() || null : null
  // For this branch link to the restaurant's own hours until the catalog is reconciled.
  const publicHours = editorial
    ? null
    : publicWeeklyHours(listing.openingHours, listing.subcategories)
  // Whether to show the Open now / Closed now line at all: only with hours.
  // Open or closed is decided in the browser (components/OpenNow), because
  // this page is saved for up to a day.
  const hasHours = Array.isArray(publicHours) && publicHours.length > 0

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
  // Nightlife, guided tours, car rental, airport transfers: listed, booking coming soon (core BOOKING_COMING_SOON_KINDS). Activities are a listing only.
  const bookingSoon = !copy && hasBookingComingSoon(subcategories)
  const tSoon = await getTranslations('comingSoon')
  // Retired amenities (core RETIRED_AMENITY_SLUGS) are never shown.
  const amenities = Array.isArray(listing.amenities)
    ? (listing.amenities as string[]).filter((slug) => !RETIRED_AMENITY_SLUGS.includes(slug))
    : []
  const hours = Array.isArray(publicHours) ? publicHours : []

  /** Whether the ruled fact table has any rows, and whether it exists at all. */
  // Type and cuisine are tags at the top now; the rows are address and visit.
  const hasRows = Boolean(address) || Boolean(editorial)
  const hasFacts = hasRows || hours.length > 0

  /**
   * Real rooms, for a hotel with room types (17 November 2026).
   * When there are any, they replace the simple room labels and the stay form:
   * the guest picks dates and rooms in the list, and the sidebar points there.
   */
  const showRooms = bookable && canHaveRoomTypes(subcategories)
  const stayRules = (listing.booking ?? {}) as BookingRules & {
    checkInTime?: string | null
    checkOutTime?: string | null
  }
  // `subcategories`: a hotel's cancellation notice for the rooms (Task 12b).
  const stayModel = bookingFormModel(stayRules, undefined, { subcategories })

  const tRooms = await getTranslations('rooms')
  const tBooking = await getTranslations('booking')
  // The top carousel: the hero and the gallery, without the seed "title art"
  // stand-ins, which are a name on a gradient rather than a photograph.
  const topImages = editorial
    ? emSherifPhotos
    : [
        ...(hero && !isSeedTitleArt(photo) ? [{ src: hero.src, alt: listing.name ?? '' }] : []),
        ...gallery.filter((image) => image.src !== hero?.src).slice(0, 11),
      ]

  const unverified = hasUnverifiedKind(listing)
  // These reads depend only on the listing. A slow related-place lookup
  // should not delay the start of the reviews or availability requests.
  // What "More like this" scores on and "Near here" starts from (lib/similar).
  const similarTo = {
    id: listing.id,
    category: unverified ? null : listing.category,
    subcategories,
    location: listing.location,
    // Nearby compares the website's town and region (lib/nearby).
    city: listing.townSlug,
    governorate: listing.region,
    amenities: Array.isArray(listing.amenities) ? (listing.amenities as string[]) : null,
    tier: listing.tier ?? null,
    brand:
      typeof listing.brand === 'number'
        ? listing.brand
        : brandRef && typeof brandRef.id === 'number'
          ? brandRef.id
          : null,
  }
  const [realRooms, reviews, answerHours, closedDates, related, nearHere] = await Promise.all([
    showRooms ? listingRoomTypes(listing.id, locale) : [],
    listingReviews(listing.id),
    bookable ? listingAnswerHours(listing.id) : null,
    closuresForListing(
      () => getPayload({ config }),
      { id: listing.id, subcategories, bookable },
      beirutDate(),
    ),
    copy?.held ? [] : findRelatedListings({ locale, listing: similarTo }),
    // Only on a public listing with a real place: a preview or a held copy
    // offers nothing around it.
    copy?.held || unverified ? [] : findNearHere({ locale, listing: similarTo }),
  ])
  // A place already offered above is not offered twice.
  const offered = new Set(related.map((entry) => entry.id))
  const around = nearHere.filter((entry) => !offered.has(entry.id))
  const highlights = reviewHighlights(reviews.reviews)
  // "Nearby" only when it is true of every suggestion: a listing alone in
  // its region still gets three suggestions, but not the word.
  const anyNear = !copy && related.length > 0 && related.every((entry) => entry.nearby.near)

  const preview = isPreviewBusiness(listing)
  const area =
    !preview && !editorial && (locale === 'en' || locale === 'ar')
      ? listingArea(listing, locale)
      : undefined
  const areaUrl = area && directory ? '/directory?' + area.query.toString() : undefined
  const kindUrl =
    !unverified &&
    parent &&
    subcategories.length === 1 &&
    !preview &&
    !editorial &&
    (locale === 'en' || locale === 'ar')
      ? parent.path + '?filter=' + encodeURIComponent(subcategories[0]!)
      : undefined
  const localKindUrl = kindUrl && area ? kindUrl + '&' + area.query.toString() : undefined
  const tagline = listing.tagline
  const answer = editorial || preview ? undefined : listingSearch(listing, locale).answer
  const schema = listingSchema(
    {
      ...listing,
      directoryAreaOnly: Boolean(copy),
      relatedSlugs: related.map((doc) => doc.slug).filter((slug): slug is string => !!slug),
      address,
      region: SHOW_LOCATION ? listing.region : null,
      town: SHOW_LOCATION ? listing.town : null,
      townAr: SHOW_LOCATION ? listing.townAr : null,
      location: SHOW_LOCATION ? point : null,
      openingHours: realRooms.length ? null : publicHours,
      publicAmenities: amenities.map((slug) => amenityLabel(slug, locale)),
      acceptsRequests: bookable && !bookingSoon,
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

  const bookingPanel = bookable ? (
    <>
      <BookingPanel
        businessId={listing.id}
        rules={
          // A guest house books whole nights, at least its minimum,
          // up to its guest cap (lib/stay-booking, Task 6).
          (isWholeProperty(listing)
            ? stayFormRules(listing.booking as BookingRules | null, stayConfigOf(listing))
            : listing.booking) as never
        }
        locale={locale as Locale}
        venue={listing.name}
        payments={(listing as { payments?: PaymentsAccepted | null }).payments}
        answerHours={answerHours}
        roomsOnPage={realRooms.length > 0}
        extras={bookingExtrasOf(listing)}
        restaurant={isRestaurantListing(subcategories)}
        subcategories={subcategories}
        nightlife={nightlifePublicOf(listing)}
        hours={listing.openingHours as OpeningHour[] | null}
      />
      <ClosedDatesNotice periods={closedDates} locale={locale as Locale} />
    </>
  ) : null

  const serviceTimes = serviceTimesOf(listing)
  const visitGroup = (listing as { visit?: { activityTypes?: unknown } | null }).visit
  const activityTypesTicked = Array.isArray(visitGroup?.activityTypes)
    ? (visitGroup.activityTypes as string[])
    : []
  const topTags = [
    ...subcategories.map((sub) => ({
      label: subcategoryLabel(sub, locale as Locale),
      kind: 'type',
    })),
    ...(editorial ? [{ label: 'Lebanese', kind: 'cuisine' }] : []),
    // The kinds of activity ticked (16 December 2026), only where the kind of
    // place states them.
    ...(visitFieldsFor(subcategories).includes('activityTypes')
      ? ACTIVITY_TYPE_SLUGS.filter((slug) => activityTypesTicked.includes(slug)).map((slug) => ({
          label: activityTypeLabel(slug, locale as Locale),
          kind: 'activity',
        }))
      : []),
    ...amenities.map((amenity) => ({
      label: amenityLabel(amenity, locale as Locale),
      kind: amenity,
    })),
  ]

  return (
    <main>
      <article className="vd-listing">
        {/* Invisible to readers, read by search engines. See lib/structured-data. */}
        {!preview && !listing.seo?.noIndex && <JsonLd data={restaurantSchema} />}

        {/*
          One top for every listing (designer, 1 Dec 2026), after the travel
          apps: the photographs as a carousel, then the name, the tags and the
          booking on paper. The navy masthead with its gradient over the photo,
          and the seed "title art" pictures, are gone: a listing without real
          photographs opens on the name instead.
        */}
        <header
          data-has-photograph={topImages.length > 0}
          data-split
          className="vd-listing-top bg-surface-base relative isolate"
        >
          <div className="mx-auto grid w-full max-w-6xl items-start gap-6 px-6 pb-10 pt-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-14 lg:pt-10">
            {/* Always a carousel frame (designer, 1 Dec 2026): until a place
                has its own photographs it shows a placeholder, so every
                listing page has the same shape. */}
            {(!copy || topImages.length > 0) && (
              <figure className="vd-listing-top-photo bg-surface-sunken relative overflow-hidden">
                {topImages.length > 0 ? (
                  <ListingCarousel
                    images={topImages}
                    prevLabel={tRooms('prev')}
                    nextLabel={tRooms('next')}
                  />
                ) : (
                  <div
                    aria-hidden
                    className="vd-listing-photo-placeholder absolute inset-0 grid place-items-center"
                  >
                    <ImageIcon className="text-ink-300 size-10" strokeWidth={1.25} />
                  </div>
                )}
              </figure>
            )}

            <div className="vd-listing-top-copy flex min-w-0 flex-col only:col-span-full">
              <Breadcrumbs
                locale={locale}
                home={nav('homepage')}
                directory={directory}
                parent={parent}
                current={{ path: `/directory/${slug}`, name: editorial?.name ?? listing.name }}
              />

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

              <Eyebrow>
                {copy?.held
                  ? copy.text.tagline
                  : [
                      categoryLabel(listing.category, locale as Locale),
                      SHOW_LOCATION ? place : null,
                    ]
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
                style={{ textAlign: dirFor(locale) === 'rtl' ? 'right' : 'left' }}
              >
                {editorial?.name ?? listing.name}
              </h1>
              {brandLink && brandLink.branches > 1 ? (
                <Link
                  href={`/brands/${brandLink.slug}`}
                  className="vd-listing-brand text-cedar-100/90 hover:text-surface-base mt-3 inline-flex min-h-[44px] items-center gap-2 text-sm underline-offset-4 hover:underline"
                >
                  <span dir="auto">{tBrand('partOf', { name: brandLink.name })}</span>
                  <span aria-hidden className="text-cedar-100/60">
                    ·
                  </span>
                  <span>{tBrand('allBranches', { count: brandLink.branches })}</span>
                </Link>
              ) : null}
              {editorial && (
                <p className="text-surface-base mt-4 max-w-prose text-lg leading-relaxed">
                  {editorial.intro}
                </p>
              )}

              <div className="text-cedar-100/80 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm empty:hidden">
                {/*
              A dot and a word, per the design. `state.success` rather than a
              brand colour: "open" is a status, and it should stay green if the
              brand ever stops being - the brand ground is navy now.

              The dot is aria-hidden because the word beside it already says
              it. Colour is never the only signal here.
            */}
                {hasHours && realRooms.length === 0 ? (
                  <OpenNow
                    hours={publicHours as OpeningHour[]}
                    openLabel={t('openNow')}
                    closedLabel={t('closedNow')}
                    variant="page"
                  />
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
              {/* Tags at the top (designer, 1 Dec 2026): the kind of place,
                  the cuisine and the amenities, in one row of chips. */}
              {!copy && <ListingTags tags={topTags} />}
              {bookable ? (
                <BookingSlot at="top">
                  <div id="book" className="vd-listing-top-booking mt-8 scroll-mt-24">
                    {bookingPanel}
                  </div>
                </BookingSlot>
              ) : null}
            </div>
          </div>
        </header>

        {/* The phone's booking bar, as on the travel apps: always in reach,
            and it takes the reader to the booking form (designer, 1 Dec 2026). */}
        {bookable ? (
          <div className="vd-book-bar bg-surface-base border-ink-100 fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t px-5 py-3 lg:hidden print:hidden">
            <div className="min-w-0 flex-1">
              <p dir="auto" className="text-ink-900 truncate text-sm font-semibold">
                {editorial?.name ?? listing.name}
              </p>
              <p className="text-ink-500 truncate text-xs">
                {tBooking('promisePay', { venue: listing.name ?? '' })}
              </p>
            </div>
            <a
              href="#book"
              className="bg-cedar-900 text-surface-base hover:bg-cedar-700 inline-flex min-h-11 shrink-0 items-center rounded-md px-6 text-sm font-medium"
            >
              {/* A hotel books a stay too (14 December 2026), not a table. */}
              {tBooking(
                isWholeProperty(listing) ||
                  canHaveRoomTypes(
                    (listing as { subcategories?: string[] | null }).subcategories ?? [],
                  )
                  ? 'headingStay'
                  : 'heading',
              )}
            </a>
          </div>
        ) : null}

        <div className="vd-listing-details mx-auto grid max-w-6xl gap-10 px-6 py-6 sm:py-14">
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
            {tagline && !copy?.held ? (
              <p dir="auto" className="font-display text-ink-700 text-2xl leading-snug lg:text-3xl">
                {tagline}
              </p>
            ) : null}

            {/* Directions sit beside Save (always), only while locations are
              shown (lib/location-display) and only when the listing has a
              point, a map link or an address to send the reader to. */}
            <div className={`flex flex-wrap items-center gap-3 ${listing.tagline ? 'mt-6' : ''}`}>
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
              <section className="mt-8" aria-labelledby="guests-say">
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
            <div className={hasFacts ? 'border-ink-100 mt-8 border-t' : undefined}>
              {hasRows ? (
                <dl>
                  {address ? (
                    <Row label={t('address')}>
                      <p className="whitespace-pre-line">{address}</p>
                      <a
                        className="text-gold-700 hover:text-ink-900 mt-1 inline-block underline underline-offset-4"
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
                      <Row label="Plan your visit">
                        <div className="flex flex-col gap-1.5">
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
                <div className="border-ink-100 grid grid-cols-[96px_1fr] gap-3 border-b py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
                  <span className="text-ink-500 text-xs">{tRooms('checkInOut')}</span>
                  <span className="text-ink-900 text-sm" dir="auto">
                    {tRooms('times', {
                      in: stayRules.checkInTime || '15:00',
                      out: stayRules.checkOutTime || '11:00',
                    })}
                  </span>
                </div>
              ) : hours.length > 0 ? (
                <details className="border-ink-100 group border-b">
                  <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[96px_1fr] items-center gap-3 py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
                    <span className="text-ink-500 text-xs">{t('openingHours')}</span>
                    <span className="text-ink-700 text-sm">
                      {t('showWeek')}
                      <span
                        aria-hidden
                        className="text-ink-500 ms-2 inline-block transition-transform group-open:rotate-180"
                      >
                        &#9662;
                      </span>
                    </span>
                  </summary>
                  <div className="pb-3 sm:ps-[180px]">
                    <OpeningHoursTable hours={hours as never} />
                  </div>
                </details>
              ) : null}

              {/* When the kitchen and the bar stop serving (22 December 2026):
                  information only, in the open, not inside the folded week. */}
              {(
                [
                  [t('kitchenCloses'), serviceTimes.kitchen],
                  [t('barCloses'), serviceTimes.bar],
                ] as const
              ).map(([label, time]) =>
                time ? (
                  <div
                    key={label}
                    className="border-ink-100 grid grid-cols-[96px_1fr] gap-3 border-b py-3 sm:grid-cols-[180px_1fr] sm:gap-4"
                  >
                    <span className="text-ink-500 text-xs">{label}</span>
                    <span className="text-ink-900 text-sm tabular-nums">
                      <bdi dir="ltr">{time}</bdi>
                    </span>
                  </div>
                ) : null,
              )}
            </div>

            {/* The place on a map, only when the listing has a point. Free embed. */}
            {SHOW_LOCATION && point ? (
              <ListingMap coordinates={point} name={listing.name ?? ''} />
            ) : null}

            {/* Contact links, hotel facilities, guest house stay and features, restaurant seating areas. */}
            <ListingExtras listing={listing} locale={locale as Locale} />

            {!copy && answer && (
              <p className="text-ink-900 mt-8 max-w-2xl leading-relaxed">
                {answer}
                {bookable && !bookingSoon && (
                  <a href="#book" className="text-gold-700 ms-2 underline underline-offset-4">
                    {t('requestVisit')}
                  </a>
                )}
              </p>
            )}
            {listing.description ? (
              <div dir="auto" className="prose-vardenia mt-8 max-w-2xl [overflow-wrap:anywhere]">
                <RichText data={listing.description as never} />
              </div>
            ) : null}

            {copy?.text.note && <p className="mt-4 max-w-2xl">{copy.text.note}</p>}
            {copy?.held && directory && (
              <Link className="vd-text-link mt-6 inline-block" href="/directory">
                {t('browse')}
              </Link>
            )}
            {copy && copy.text.links.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-5">
                {copy.text.links.map(([label, href]) => (
                  <a
                    key={href}
                    href={href}
                    className="vd-text-link"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {label}
                  </a>
                ))}
              </div>
            )}
            {copy?.text.suggestion && (
              <div className="mt-5 max-w-2xl">
                <p>{copy.text.suggestion}</p>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                  {copy.also.map(([other, label]) => (
                    <Link key={other} className="vd-text-link" href={'/directory/' + other}>
                      <bdi>{label}</bdi>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {area && (areaUrl || kindUrl) && (locale === 'en' || locale === 'ar') && (
              <VisitNotes
                locale={locale}
                area={area.label}
                areaUrl={areaUrl}
                kind={!unverified && subcategories.length === 1 ? subcategories[0] : undefined}
                kindUrl={kindUrl}
                localKindUrl={localKindUrl}
                bookable={copy ? undefined : bookable && !bookingSoon}
                kitchenKnown={serviceTimes.kitchen !== null}
                name={listing.name}
                pastEvent={listing.slug === 'beirut-kelna-sawa'}
              />
            )}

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
                {...(stayModel.cancelNoticeHours
                  ? { cancelNoticeHours: stayModel.cancelNoticeHours }
                  : {})}
              />
            ) : null}

            {/* The menu, as a link to the file; opens in a new tab. */}
            <ListingMenu menu={listing.menu} title={t('menu')} label={t('viewMenu')} />

            {gallery.length > 0 ? (
              <section className="mt-10">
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
            <section id="reviews" className="mt-10 scroll-mt-24">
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

          {/* On a phone or tablet the booking comes last, after all the
              information (designer, 1 Dec 2026). BookingSlot mounts only one
              of the two places, so `#book` stays unique. */}
          {bookable ? (
            <BookingSlot at="end">
              <div id="book" className="vd-listing-end-booking max-w-3xl scroll-mt-24">
                {bookingPanel}
              </div>
            </BookingSlot>
          ) : null}
        </div>

        {/*
        Somewhere to go next.

        This is the only page on the site most readers will ever see - they
        scanned a code, they landed here, and the browser has no history to go
        back through. Three more places is the difference between a visit of one
        page and a visit of two.
      */}
        {guide && (
          <div className="mx-auto max-w-6xl px-6 pb-10">
            <Link href={guide.href} className="vd-text-link">
              {guide.name}
            </Link>
          </div>
        )}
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
        {around.length > 0 ? (
          <section className="bg-surface-base border-ink-100 border-t">
            <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
              <Eyebrow>{t('nearby')}</Eyebrow>
              <h2 className="text-ink-900 mt-3 text-3xl sm:text-4xl">{t('nearHere')}</h2>
              <div className="mt-10">
                <ListingGrid
                  listings={around}
                  locale={locale}
                  kind="related"
                  distances={new Map(around.map((entry) => [entry.id, entry.nearby.km]))}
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
        {!hidden.includes('directory') && (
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
        )}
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
    // Compact (designer, 1 Dec 2026): label and value side by side on a phone
    // too, in a tighter row.
    <div className="border-ink-100 grid grid-cols-[96px_1fr] gap-3 border-b py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-ink-500 pt-0.5 text-xs">{label}</dt>
      <dd className="text-ink-700 text-sm leading-snug">{children}</dd>
    </div>
  )
}
