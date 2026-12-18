import review from '../lib/directory-review.json'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { Link } from '../i18n/routing'
import type { MediaField } from '../lib/media'
import { categoryLabel, websitePlaceLabel } from '../lib/labels'
import { SHOW_LOCATION } from '../lib/location-display'
import type { OpeningHour } from '../lib/hours'
import { OpenNow } from './OpenNow'
import { tripDayLabel, tripQuery, TRIP_DEFAULT_TIME, type Trip } from '../lib/trip'
import type { TripVerdict } from '../lib/trip-availability'
import { Plate, Tier } from './ui'
import { SaveButton } from './SaveButton'

/**
 * "0.4", "2.4", "18": a decimal only while it tells somebody something.
 * Latin digits, like every other number the site prints.
 */
export function formatKm(km: number): string {
  return new Intl.NumberFormat('en', {
    maximumFractionDigits: km < 10 ? 1 : 0,
    minimumFractionDigits: 0,
  }).format(Math.max(km, 0.1))
}

interface Props {
  slug: string
  name: string
  tagline?: string | null
  category?: string | null
  /** The website's region and town (core website-location), never the magazine's. */
  region?: string | null
  town?: string | null
  townAr?: string | null
  verified?: boolean | null
  /** Top commercial tier. Separate from `verified` on purpose - see ui/Tier. */
  signature?: boolean | null
  heroImage?: MediaField
  /** Reference code, printed under the QR on the page this listing appears on. */
  reference?: string | null
  /** The place's opening hours, for the "Open now" cue. Shape as stored. */
  openingHours?: unknown
  /** Set on the first card above the fold so its image preloads. */
  priority?: boolean
  /** The photo's display width, for the browser to pick a file. See ListingGrid. */
  sizes?: string
  /** The guest's plans, carried onto the listing's link. See lib/trip. */
  trip?: Trip | null
  /** Whether this place could take those plans; only set for bookable places. */
  verdict?: TripVerdict | null
  /** Stay or table, for how the verdict is worded. */
  stay?: boolean
  /** How far this place is from the listing it is suggested on, when both have coordinates. */
  distanceKm?: number | null
  /**
   * A restaurant brand with 2+ published branches (lib/brand-collapse): the
   * card shows the brand and opens its page, where the guest picks a branch.
   */
  brandCard?: { name: string; slug: string; branches: number; towns: string[] } | null
  /** The town filter in use, so a brand card can say "Branch in <town>". */
  townFilter?: string | null
  locale: Locale
}

/**
 * One listing in a grid.
 *
 * # The whole card is the link
 *
 * A card with a linked heading and an unlinked image gives a reader two targets
 * where they perceive one, and on a phone the image is the part a thumb lands
 * on. So the anchor's hit area covers the whole card and a keyboard user tabs
 * through it once.
 *
 * It is a stretched link, not an anchor wrapped around everything: the anchor is
 * on the name alone and its `::after` is stretched over the card. The card also
 * carries a save button, and a button nested inside an anchor is invalid HTML
 * that behaves unpredictably; keeping the anchor small lets the heart sit beside
 * it rather than inside it, above the overlay on z-index so it takes its own
 * clicks.
 *
 * # What is on it, and why in this order
 *
 * Category, then name, then place, then the marks. That is the order somebody
 * scanning a grid actually reads: what kind of thing, what it is called,
 * whether it is near them. No price: listings show none (decided 10 November
 * 2026). The tier badges
 * sit on the image because they qualify the listing as a whole rather than any
 * one line of it.
 *
 * The reference code is set in mono at the bottom because every listing here has
 * a printed twin, and a catalogue number is the cue that says so.
 *
 * # No Verified badge
 *
 * Every listing is visited and checked by Vardenia before it appears (the
 * owner's rule since 9 November 2026), so a badge on some cards would suggest
 * the others are not. The `verified` prop is still accepted from the callers
 * and is not shown.
 */
export function ListingCard({
  slug,
  name,
  tagline,
  category,
  region,
  town,
  townAr,
  signature,
  heroImage,
  reference,
  openingHours,
  priority = false,
  sizes,
  trip,
  verdict,
  stay = false,
  distanceKm = null,
  brandCard = null,
  townFilter = null,
  locale,
}: Props) {
  const t = useTranslations('directory')
  const tBrand = useTranslations('brandPage')
  const underReview = !category && review.includes(slug)
  const booking = useTranslations('booking')
  // Hidden for now; see lib/location-display.
  const place = SHOW_LOCATION ? websitePlaceLabel({ region, town, townAr }, locale) : null
  // "Open now" is only ever shown when confidently open. `null` (no hours) and
  // closed both render nothing: a grid of "Closed" badges is noise, and a card
  // is a reason to visit, not a warning off. Decided in the browser (OpenNow),
  // because the pages holding these cards are saved for up to a day.

  return (
    // `relative` is the containing block for the stretched link below: the anchor
    // wraps only the name, but its `::after` is absolutely positioned against this
    // article and covers the whole card, so a click anywhere on it opens the
    // listing while the anchor stays small enough to hold nothing interactive.
    //
    // The focus ring is on the whole card, not the name: a stretched link is
    // keyboard-focused on its small anchor, and a ring around two words of a
    // heading is easy to miss on a grid. `has-[a:focus-visible]` moves it to the
    // card, and the anchor drops its own outline below so the two do not stack.
    <article className="vd-listing-card has-[a:focus-visible]:outline-gold-500 group relative has-[a:focus-visible]:outline has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2">
      <div className="vd-card-media relative">
        <Plate image={heroImage} ratio="portrait" interactive priority={priority} sizes={sizes} />

        {/*
          The category moved onto the plate as a chip, and the tier badges sit
          at the far end of the same row.

          On the design's own cards the category is the only label above the
          fold of a grid, and it is the one a reader scans by: "hotel" or
          "restaurant" narrows a page of twenty-four far faster than a name
          does. Set on ivory so it stays legible over any photograph.

          # One flex row, not two absolutes

          They were two absolutely positioned corners, which is what the design
          draws and what breaks: at two columns on a 375px phone the card is
          about 150px wide, and "HOSPITALITY" ran straight under "VERIFIED".
          A row that spans the plate cannot overlap however narrow it gets -
          the badge keeps its size and the category truncates, which is the
          right way round because a clipped word is still readable and a
          covered one is not.
        */}
        <div className="vd-card-labels pointer-events-none absolute inset-x-3 top-3 flex items-start gap-2">
          <span className="vd-card-category bg-surface-base/95 text-ink-900 min-w-0 truncate px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em]">
            {underReview ? tagline : categoryLabel(category, locale)}
          </span>

          {signature ? (
            <div className="ms-auto flex shrink-0 gap-1.5">
              <Tier kind="signature" />
            </div>
          ) : null}
        </div>

        {/*
          The heart, in the plate's end-bottom corner where the top row's
          category and tier badges never reach. It is a sibling of the card's
          link, not nested inside it - a button inside an anchor is invalid, and
          the stretched link below is what lets it sit outside one. Its `z-10`
          puts it above that anchor's `::after` overlay, so a press lands on the
          heart and a press anywhere else on the card follows the link.
        */}
        <div className="vd-card-save absolute bottom-3 end-3 z-10">
          <SaveButton slug={slug} name={name} />
        </div>
      </div>

      {/*
        Below the plate rather than inside a bordered box. The card chrome it
        replaces - border rounded-md, radius, lift and shadow on hover - made every
        listing look like a control to be clicked. The photograph is the card
        now, and the type sits under it the way a caption sits under a plate
        in print.
      */}
      <div className="vd-card-caption mt-4">
        {place || distanceKm !== null ? (
          <p className="vd-card-place text-ink-500 font-mono text-[10px] uppercase tracking-[0.14em]">
            {/* The distance first: on a suggestion it is the reason it is here. */}
            {distanceKm !== null ? (
              <span className="text-gold-700">{t('distanceKm', { km: formatKm(distanceKm) })}</span>
            ) : null}
            {distanceKm !== null && place ? ' · ' : null}
            {place}
          </p>
        ) : null}

        {/* `dir="auto"` on the two fields a person typed. The rest of this
            card is built from the taxonomy, which is translated, so it
            follows the page. A listing's own name and tagline fall back to
            English until translated, and a fixed direction would be wrong at
            one end or the other of that. */}
        <h3
          dir="auto"
          className="text-ink-900 group-hover:text-gold-700 mt-1.5 text-[1.4rem] leading-tight transition-colors"
        >
          {/* The link is on the name and nothing else; `after:inset-0` stretches
              its hit area over the whole article (see the `relative` above). The
              anchor holds only text, so the heart can be a sibling rather than a
              button nested in a link. */}
          <Link
            href={
              brandCard
                ? `/brands/${brandCard.slug}`
                : trip
                  ? { pathname: `/directory/${slug}`, query: tripQuery(trip) }
                  : `/directory/${slug}`
            }
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
          >
            {brandCard ? brandCard.name : name}
          </Link>
        </h3>
        {brandCard ? (
          <p className="vd-card-brand text-ink-700 mt-1 text-sm">
            {townFilter && SHOW_LOCATION
              ? tBrand('branchIn', { town: townFilter })
              : tBrand('allBranches', { count: brandCard.branches })}
            {!townFilter && SHOW_LOCATION && brandCard.towns.length > 0 ? (
              <span className="text-ink-500"> · {brandCard.towns.slice(0, 3).join(', ')}</span>
            ) : null}
          </p>
        ) : null}

        <div className="text-ink-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {/* A status, so it takes the semantic green rather than a brand
              colour - the same call the listing page makes. */}
          <OpenNow
            hours={openingHours as OpeningHour[] | null | undefined}
            openLabel={t('openNow')}
            variant="card"
          />
        </div>

        {/*
          Whether this place could take the guest's plans. Green and with a dot
          only when it could, like Open now; the other answers are grey, because
          a card is a reason to visit, not a warning off. Worded as a fact about
          the day, never as a count of what is left.
        */}
        {trip && verdict ? (
          <p
            className={
              verdict.kind === 'free'
                ? 'text-state-success mt-2 flex items-center gap-1.5 text-xs font-medium'
                : 'text-ink-500 mt-2 text-xs'
            }
          >
            {verdict.kind === 'free' ? (
              <span aria-hidden className="bg-state-success size-1.5 shrink-0 rounded-full" />
            ) : null}
            {verdict.kind === 'free'
              ? stay
                ? t('tripFreeStay', {
                    date: tripDayLabel(trip.date, locale),
                    nights: booking('nightCount', { count: trip.nights }),
                  })
                : t('tripFreeAt', {
                    date: tripDayLabel(trip.date, locale),
                    time: trip.time ?? TRIP_DEFAULT_TIME,
                  })
              : verdict.kind === 'full'
                ? t('tripFull')
                : verdict.kind === 'closed'
                  ? t('tripClosed')
                  : verdict.kind === 'party'
                    ? t('tripParty', { party: trip.party + (trip.children ?? 0) })
                    : verdict.kind === 'notice'
                      ? t('tripNotice')
                      : t('tripOther')}
          </p>
        ) : null}

        {/*
          The design has no tagline and this keeps one, deliberately.
          Its sample data had none to show; production has them on 127
          listings, and a line saying what a place actually is helps a reader
          choose more than the tighter grid does. Clamped to two lines so it
          cannot unbalance a row. Worth putting back to the designer.
        */}
        {tagline && !underReview ? (
          <p
            dir="auto"
            className="vd-card-body text-ink-500 mt-2 line-clamp-2 text-sm leading-relaxed"
          >
            {tagline}
          </p>
        ) : null}

        {reference ? (
          <p className="text-ink-500 mt-3 font-mono text-[10px] tracking-[0.1em]">{reference}</p>
        ) : null}
      </div>
    </article>
  )
}
