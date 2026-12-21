import type { Locale } from '@vardenia/i18n'
import type { ListingSummary } from '../lib/listings'
import type { BrandCard } from '../lib/brand-collapse'
import { ListingCard } from './ListingCard'
import { bookingFormModel } from '../lib/booking-form'
import type { BookingRules } from '../lib/availability'
import type { Trip } from '../lib/trip'
import type { TripVerdict } from '../lib/trip-availability'
import { EmptyState } from './ui'
import { publicWeeklyHours } from '../lib/hours'

/**
 * A page of listings, or the sentence explaining why there are none.
 *
 * Shared by the directory and by all seven section pages. Before this, the grid
 * markup and the card props were written out in each place that showed
 * listings, which is how two views of the same data drift into looking like two
 * different products - and the section pages would have doubled the number of
 * copies on the day they were added.
 *
 * # The empty case is a component now, not a sentence
 *
 * It used to be a single centred line of grey text. An empty result is the
 * moment a reader is most likely to leave, and a bare "No listings match" tells
 * them nothing about which of their five filters to drop. See ui/EmptyState.
 *
 * # Only the first card preloads its image, and only when asked
 *
 * `priority` on every card would have twenty images competing for a phone's
 * bandwidth with the one at the top of the screen. On the first card of a
 * results page it is the largest thing above the fold and worth preloading.
 *
 * This used to apply that to the first card everywhere, which was wrong on two
 * of the five pages that use this grid, and measurably so. On the homepage the
 * grid sits under a full-height hero that is itself `priority`, so the page
 * emitted two `<link rel="preload" as="image">` tags and the one that was not
 * the LCP competed with the one that was - on a throttled mobile connection,
 * which is where Lighthouse measured an LCP of 6.5s. On a listing page the
 * "More like this" grid is at the very bottom, and it preloaded there too, on
 * all 153 of them.
 *
 * So the caller says. `eager` defaults to off, which is the direction that
 * fails quietly rather than expensively, and matches what ui/Plate already says
 * about `priority`: callers opt in per page rather than getting a default that
 * is wrong somewhere.
 */
/**
 * Where the grid is being used, which decides its shape.
 *
 * `directory` is the working grid: an even three columns, every card the same
 * size, because somebody scanning two hundred listings is comparing them and
 * anything that makes one louder than another is in the way.
 *
 * `editorial` is the homepage band from the 2026 design: four columns, the
 * first card twice as wide and twice as tall, the fourth dropped half a card.
 * Nobody is comparing here - it is a taste of the directory, and the
 * asymmetry is what makes six listings read as a spread rather than as the
 * first page of results.
 *
 * `related` is the three suggestions at the foot of a listing page. It reaches
 * three columns a breakpoint earlier than `directory` does, because it holds
 * exactly three cards: at `lg` the directory's two columns would leave the
 * third stranded on a row of its own with a gap beside it.
 */
export type GridKind = 'directory' | 'editorial' | 'related'

const GRIDS: Record<GridKind, string> = {
  /*
    Two columns from the narrowest width, not one.

    The plates are 4:5 now rather than 4:3, so a single column on a phone gave
    one listing per screen and made a 308-entry directory feel endless. Two
    upright cards side by side is what the design draws and what the shape is
    for. Three only at `xl`, because at `lg` a third column takes the cards
    below the width where a name and a place fit on one line each.
  */
  /*
    Phones (designer, 1 Dec 2026): one card per row, in the food-app pattern,
    with a landscape photo (see all-screens.css) so a card is not a whole
    screen tall. Two columns from `sm`, three on wide screens, as before.
  */
  directory:
    'grid grid-cols-1 gap-y-8 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 xl:grid-cols-3 xl:gap-x-8',
  editorial:
    'grid grid-cols-1 gap-y-8 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 lg:grid-cols-4 lg:gap-x-8',
  related:
    'grid grid-cols-1 gap-y-8 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 lg:grid-cols-3 lg:gap-x-8',
}
/**
 * How wide a card's photo is in each grid, matching GRIDS above, so a phone
 * downloads a photo for half its screen rather than all of it. Plate's default
 * assumed one card per row on a phone, but every grid here has two, and a
 * listing page's six nearby places came in at twice the size they are shown
 * (Lighthouse, 10 November 2026). The editorial band keeps the default: its
 * cards span different widths.
 */
const PHOTO_SIZES: Partial<Record<GridKind, string>> = {
  directory: '(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 33vw',
  related: '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw',
}

/** What each card contributes to the editorial layout, by position. */
const EDITORIAL_SPANS: Record<number, string> = {
  0: 'sm:col-span-2 lg:row-span-2',
  3: 'lg:translate-y-12',
}

export function ListingGrid({
  listings,
  locale,
  empty,
  emptyBody,
  emptyAction,
  kind = 'directory',
  eager = false,
  trip,
  verdicts,
  distances,
  townFilter = null,
}: {
  listings: ListingSummary[]
  /** The town filter in use, in the page's language, for brand cards. */
  townFilter?: string | null
  locale: Locale
  /** What to say when the filter matches nothing. */
  empty: string
  /** What the reader can do about it. */
  emptyBody?: string
  emptyAction?: React.ReactNode
  kind?: GridKind
  /**
   * Whether this grid is the first thing on the screen.
   *
   * Only the caller knows. See the note above the component: the grid used to
   * decide for itself and was wrong on two of its five pages.
   */
  eager?: boolean
  /** The guest's plans and, per bookable listing, whether it could take them. */
  trip?: Trip | null
  verdicts?: Map<number, TripVerdict>
  /** Kilometres from the listing being read, for the suggestions at its foot. */
  distances?: Map<number, number | null>
}) {
  if (listings.length === 0) {
    return <EmptyState title={empty} body={emptyBody} action={emptyAction} />
  }

  const editorial = kind === 'editorial'

  return (
    <div className={`vd-listing-grid ${GRIDS[kind]}`} data-kind={kind}>
      {listings.map((listing, index) => (
        <div key={listing.id} className={editorial ? EDITORIAL_SPANS[index] : undefined}>
          <ListingCard
            slug={listing.slug ?? ''}
            name={listing.name ?? ''}
            tagline={listing.tagline}
            category={listing.category}
            region={listing.region}
            town={listing.town}
            townAr={listing.townAr}
            verified={listing.verified}
            heroImage={listing.heroImage as never}
            openingHours={publicWeeklyHours(listing.openingHours, listing.subcategories)}
            priority={eager && index === 0}
            sizes={PHOTO_SIZES[kind]}
            trip={trip}
            distanceKm={distances?.get(listing.id) ?? null}
            verdict={verdicts?.get(listing.id)}
            stay={
              verdicts?.has(listing.id)
                ? bookingFormModel(listing.booking as BookingRules | null).mode === 'nights'
                : false
            }
            brandCard={(listing as { brandCard?: BrandCard }).brandCard ?? null}
            townFilter={townFilter}
            locale={locale}
          />
        </div>
      ))}
    </div>
  )
}
