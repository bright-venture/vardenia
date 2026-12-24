import { BookingRefine } from '../../../../../components/partner/BookingRefine'
import { placeIds, placeListings } from '../../../../../lib/partner-place'
import { AccountEmptyState } from '../../../../../components/account/AccountEmptyState'
import { PageHero } from '../../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { dataLocale, isLocale, type Locale } from '@vardenia/i18n'
import {
  BOOKING_STATUSES,
  billChangeOf,
  fixedBillFor,
  isPricedStay,
  isRestaurantListing,
  ownerVisitMoves,
  visitStage,
  type BookingStatus,
  type VisitStage,
} from '@vardenia/core'
import { Link, redirect } from '../../../../../i18n/routing'
import { bookingTabs } from '../../../../../lib/partner-tabs'
import { currentOwner, ownerBookings } from '../../../../../lib/session'
import {
  BOOKING_WINDOWS,
  bookingFilterQuery,
  DEFAULT_FILTER,
  isFiltered,
  parseBookingFilter,
  type BookingFilter,
  type BookingWindow,
} from '../../../../../lib/booking-filters'
import { addDays, beirutDate, beirutDayLabel, beirutTime } from '../../../../../lib/beirut'
import { LINK, NOTICE_INFO } from '../../../../../components/formStyles'
import { seatingAreaLabel } from '../../../../../lib/seating-label'
import { formatUsd } from '@vardenia/core/price-quote'
import { nightlifeViewOf } from '../../../../../lib/nightlife-view'
import { ownerStayNights } from '../../../../../lib/booking-kind'
import { qrDataUrl } from '../../../../../lib/qr-image'
import { visitQrUrl } from '../../../../../lib/visit-confirmation'
import { afterVisitBillingEnabled } from '../../../../../lib/feature-flags'
import { BookingActions } from '../../../../../components/BookingActions'

/**
 * The reservation book: every booking for the listings this account manages,
 * and the buttons that answer them.
 *
 * Until this existed, an owner had no way in at all - only staff could confirm
 * or decline a booking, through the admin panel. That works for the first few
 * venues and stops working immediately after.
 *
 * # It used to be three fixed lists
 *
 * Requests, upcoming and past, all rendered at once. That is the right shape for
 * a venue with four bookings and the wrong one for a venue with four hundred: a
 * restaurant looking for one table on Saturday was scrolling for it, and there
 * was no way to ask a question as ordinary as "who did not turn up last month".
 *
 * Now it is one filtered list, and the filters live in the query string - the
 * same choice as the public directory. Every view is a real address that can be
 * bookmarked, reloaded, or sent to whoever actually answers the phone, and the
 * page stays a server component with no client state to drift out of step.
 *
 * # The filtering is not done here
 *
 * `ownerBookings` runs with the owner's own session and `overrideAccess: false`,
 * so the `{ business: { in: ownedBusinessIds(user) } }` constraint on the
 * Bookings collection is applied in the database. Nothing on this page decides
 * which bookings belong to whom, which is the only arrangement that stays safe
 * when somebody edits this file later. The filters narrow that set; nothing they
 * can say will widen it.
 *
 * Dynamic and noindex: it is somebody's reservation book.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
  searchParams: Promise<{
    status?: string
    window?: string
    q?: string
    day?: string
    sort?: string
    page?: string
  }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partner' })
  // A place that never books is sent on to the Business profile: name the tab
  // it lands on, so the browser tab never reads "Your bookings" on the way.
  const listings = await placeListings().catch(() => [])
  const title = bookingTabs(listings).bookings ? t('title') : t('tabListing')
  return { title, robots: { index: false, follow: false } }
}

export default async function PartnerPage({ params, searchParams }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('partner')
  const owner = await currentOwner()

  if (!owner) {
    return (
      <main data-gate="bookings" className="vd-account-gate">
        <PageHero title={t('title')} intro={t('signInToSee')} place={5} locale={locale}>
          <Link href="/partner/login" className="vd-button">
            {t('signIn')}
          </Link>
        </PageHero>
      </main>
    )
  }

  // No Bookings tab (a place that can never book, like a cafe, lib/partner-tabs):
  // the dashboard opens on the Business profile instead of an empty book.
  // The chosen place only (lib/partner-place), for an owner with several.
  const [listings, places] = await Promise.all([placeListings(), placeIds()])
  if (!bookingTabs(listings).bookings) redirect({ href: '/partner/listing', locale })

  // Booking switched off on every place here that could book (15 December
  // 2026): the tab stays, so say why nothing new arrives. Only the team turns
  // booking on or off (admin), for every kind of place.
  const bookingOff = listings.length > 0 && !listings.some((l) => l.canBook && l.bookingEnabled)

  const query = await searchParams
  const filter = parseBookingFilter(query)
  const { docs, totalDocs, awaiting, page, totalPages } = await ownerBookings(
    filter,
    100,
    Number(query.page) || 1,
    places,
  )

  /**
   * Tonight, counted from what is already on the page.
   *
   * The upcoming list is sorted ascending, so today's bookings are its front.
   * Anything cancelled is excluded - a cancelled table is not a cover, and
   * counting it would overstate the evening to the person cooking for it.
   *
   * Only stated on the default view. On "past" or a status filter the docs are
   * not today's and the sentence would be a guess dressed as a fact.
   */
  const today = beirutDate()
  const tonight =
    filter.window === 'upcoming' && !filter.day
      ? docs.filter(
          (row) => beirutDate(new Date(row.start)) === today && row.status !== 'cancelled',
        )
      : []

  const covers = tonight.reduce((sum, row) => sum + (row.partySize ?? 0), 0)

  const summary = [
    tonight.length > 0 ? t('summaryTonight', { covers, bookings: tonight.length }) : '',
    // The banner below already says this, except on the pending view itself.
    awaiting > 0 && filter.status === 'pending' ? t('summaryAwaiting', { count: awaiting }) : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      {/*
        The sentence the owner came for, before the controls they did not.

        Both halves are already in hand: `awaiting` is counted outside the filter
        for the reason below, and today's bookings are the front of an ascending
        upcoming list, so neither costs a query. On any other view the summary
        says nothing rather than guessing - "tonight" is not a fact a page
        showing last March can state.
      */}
      <h1>{t('tabBookings')}</h1>
      {bookingOff ? (
        <p className={`${NOTICE_INFO} mt-8`} role="status">
          {t('bookingOffTeam')}
        </p>
      ) : null}

      {summary ? <p className="text-ink-700 mt-6 text-sm leading-relaxed">{summary}</p> : null}

      {/* Counted outside the filter and shown above it. A request waiting for an
          answer is the only thing here costing somebody something while it sits,
          so it stays visible while the reader is looking at last month's
          no-shows. It links to the filter rather than rendering a second list -
          the previous version showed pending bookings twice on one page, each
          with its own Accept button, which reads as two requests from the same
          person. */}
      {awaiting > 0 && filter.status !== 'pending' ? (
        <p className={`${NOTICE_INFO} mt-8 flex flex-wrap items-center gap-3`}>
          <span>{t('requestsWaiting', { count: awaiting })}</span>
          {/* Every window: a request left unanswered past its date is still one. */}
          <Link href="/partner?status=pending&window=all" className={LINK}>
            {t('reviewRequests')}
          </Link>
        </p>
      ) : null}

      <FilterBar filter={filter} locale={locale as Locale} />

      {totalDocs > 0 ? (
        <p className="text-ink-500 mt-6 text-sm">{t('resultCount', { count: totalDocs })}</p>
      ) : null}

      {docs.length === 0 ? (
        <AccountEmptyState
          kind="bookings"
          message={
            filter.window === 'upcoming' && filter.status === 'all' && !isFiltered(filter)
              ? t('noUpcoming')
              : isFiltered(filter)
                ? t('noMatches')
                : t('noBookings')
          }
          action={
            filter.window === 'upcoming' && filter.status === 'all' && !isFiltered(filter)
              ? { href: '/partner?window=past', label: t('windowPast') }
              : isFiltered(filter)
                ? { href: '/partner', label: t('clearFilters') }
                : undefined
          }
        />
      ) : (
        <BookingList bookings={docs} locale={locale as Locale} showBusiness={listings.length > 1} />
      )}

      {totalPages > 1 ? (
        <nav
          className="border-ink-100 mt-10 flex items-center justify-between gap-4 border-t pt-6 text-sm"
          aria-label={t('pageOf', { page, pages: totalPages })}
        >
          {page > 1 ? (
            <Link href={pageHref(filter, page - 1)} className={LINK}>
              {t('pagePrev')}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-500">{t('pageOf', { page, pages: totalPages })}</span>
          {page < totalPages ? (
            <Link href={pageHref(filter, page + 1)} className={LINK}>
              {t('pageNext')}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  )
}

/** The same view, on another page. */
function pageHref(filter: BookingFilter, page: number): string {
  const base = `/partner${bookingFilterQuery(filter)}`
  if (page <= 1) return base
  return `${base}${base.includes('?') ? '&' : '?'}page=${page}`
}

/**
 * "2 days ago", in the reader's language, from the platform rather than a
 * sentence per unit in ten message files.
 */
function ago(iso: string | undefined, locale: Locale): string | null {
  const then = iso ? new Date(iso).getTime() : NaN
  if (!Number.isFinite(then)) return null
  const minutes = Math.round((Date.now() - then) / 60_000)
  const format = new Intl.RelativeTimeFormat(dataLocale(locale), { numeric: 'auto' })
  if (minutes < 60) return format.format(-Math.max(1, minutes), 'minute')
  if (minutes < 48 * 60) return format.format(-Math.round(minutes / 60), 'hour')
  return format.format(-Math.round(minutes / 1440), 'day')
}

/**
 * The filters, as links and one small form.
 *
 * Links rather than a dropdown, because each one is a view worth having an
 * address for. The search is a plain GET form so that submitting it produces the
 * same kind of URL a chip does, and the browser's own back button undoes it.
 */
async function FilterBar({ filter, locale }: { filter: BookingFilter; locale: Locale }) {
  const t = await getTranslations('partner')
  const status = await getTranslations('bookingStatus')

  const windowLabel: Record<BookingWindow, string> = {
    upcoming: t('windowUpcoming'),
    past: t('windowPast'),
    all: t('windowAll'),
  }

  const href = (next: Partial<BookingFilter>) =>
    `/partner${bookingFilterQuery({ ...filter, ...next })}`

  return (
    <section className="partner-filters" aria-label={t('filters')}>
      {/*
        Two rows (9 December 2026). First: which dates, and the search, the
        two things an owner reaches for. Second: status, one day and the order,
        which apply as soon as they change (components/partner/BookingRefine).
      */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {BOOKING_WINDOWS.map((value) => (
            // A window and a chosen day exclude each other: picking a window clears the day.
            <Chip
              key={value}
              href={href({ window: value, day: '' })}
              active={!filter.day && filter.window === value}
            >
              {windowLabel[value]}
            </Chip>
          ))}
        </div>

        {/* A plain GET form, so a search makes the same kind of address a chip
            does. The other filters ride along as hidden fields. */}
        <form
          action={`/${locale}/partner`}
          method="get"
          role="search"
          className="w-full md:max-w-xs"
        >
          {filter.status !== 'all' ? (
            <input type="hidden" name="status" value={filter.status} />
          ) : null}
          {filter.window !== DEFAULT_FILTER.window ? (
            <input type="hidden" name="window" value={filter.window} />
          ) : null}
          {filter.day ? <input type="hidden" name="day" value={filter.day} /> : null}
          {filter.sort ? <input type="hidden" name="sort" value={filter.sort} /> : null}

          <label className="sr-only" htmlFor="partner-search">
            {t('searchLabel')}
          </label>
          {/* The focus ring is the box's; see the bill field in BookingActions. */}
          <div className="vd-field-group border-ink-100 bg-surface-raised flex h-11 items-stretch overflow-hidden rounded-md border transition-colors">
            <input
              id="partner-search"
              name="q"
              type="search"
              defaultValue={filter.search}
              placeholder={t('searchPlaceholder')}
              className="text-ink-900 placeholder:text-ink-500 w-full min-w-0 bg-transparent px-3 text-sm"
            />
            <button
              type="submit"
              className="bg-cedar-900 text-surface-base hover:bg-cedar-700 shrink-0 px-4 text-sm transition-colors"
            >
              {t('searchAction')}
            </button>
          </div>
        </form>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <BookingRefine
            filter={filter}
            labels={{
              status: t('statusLabel'),
              statusAll: t('statusAll'),
              statuses: Object.fromEntries(BOOKING_STATUSES.map((value) => [value, status(value)])),
              day: t('dayLabel'),
              order: t('sortLabel'),
              orderDefault: t('sortDefault'),
              orders: {
                soonest: t('sortSoonest'),
                latest: t('sortLatest'),
                received: t('sortReceived'),
              },
            }}
          />
        </div>
        {isFiltered(filter) || filter.sort ? (
          <Link
            href="/partner"
            className={`${LINK} inline-flex h-11 shrink-0 items-center text-sm`}
          >
            {t('clearFilters')}
          </Link>
        ) : null}
      </div>
    </section>
  )
}

function Chip({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className="partner-window inline-flex items-center text-sm"
    >
      {children}
    </Link>
  )
}

type BookingDoc = Awaited<ReturnType<typeof ownerBookings>>['docs'][number]

/**
 * The coloured edge down the left of a row, and the word beside it.
 *
 * Colour is never the only signal - the status is also written out - for the
 * reason ui/Tier gives about verified: a border a reader cannot distinguish is
 * not a status, it is decoration. `state.*` rather than brand colours, because
 * these are statuses and should stay green and gold if the brand stops being.
 */
const STATUS_EDGE: Record<string, string> = {
  pending: 'border-s-gold-700',
  confirmed: 'border-s-state-success',
  completed: 'border-s-state-success',
  cancelled: 'border-s-ink-100',
  /**
   * `no-show`, not `missed`. Both tables were keyed on the word the interface
   * prints rather than the value the database stores, so the one status worth
   * spotting from across a room fell through to the neutral fallback and drew
   * itself grey. The `satisfies` is what makes that a compile error rather than
   * a colour nobody notices is missing: it rejects a key that is not a real
   * status. It cannot require every status to be listed, since the fallback is
   * deliberate, so a new status still needs a colour adding by hand.
   */
  'no-show': 'border-s-state-danger',
} satisfies Partial<Record<BookingStatus, string>>

const STATUS_TEXT: Record<string, string> = {
  pending: 'text-gold-700',
  confirmed: 'text-state-success',
  completed: 'text-state-success',
  cancelled: 'text-ink-500',
  'no-show': 'text-state-danger',
} satisfies Partial<Record<BookingStatus, string>>

/**
 * The reservation book, grouped by the day it is worked.
 *
 * # Why the time is the biggest thing on the row
 *
 * The guest's name used to be. But nobody scans a service by name - a kitchen
 * scans it by clock, and decides a table from the time and the number of
 * covers. Those two now sit together in their own column, in mono so the digits
 * line up down the page, and everything else is the detail beside them.
 *
 * # Why it is grouped
 *
 * A flat list is right for four bookings and wrong for four hundred. A venue
 * thinks in services: tonight, then Saturday. The headings also give the page
 * somewhere to breathe when there are thirty rows.
 *
 * # Cancelled recedes rather than disappears
 *
 * It is still a fact about the evening - a table that was booked and is not
 * coming - so it stays readable and stops competing: struck time, muted, no
 * fill. Before this it had the same weight as a live booking, which is the
 * opposite of true.
 */
async function BookingList({
  bookings,
  locale,
  showBusiness,
}: {
  bookings: BookingDoc[]
  locale: Locale
  /** Only worth printing on a row when the account manages more than one. */
  showBusiness: boolean
}) {
  const status = await getTranslations('bookingStatus')
  const t = await getTranslations('partner')
  const booking = await getTranslations('booking')
  const nightlife = await getTranslations('nightlife')

  const today = beirutDate()
  const tomorrow = addDays(today, 1)

  /**
   * The visit stage of each booking, and the QR for those awaiting a scan.
   * Built here, on the server, from the signed token: the browser is only ever
   * handed the finished image.
   */
  const billingOn = afterVisitBillingEnabled()
  const visit = new Map<number | string, { stage: VisitStage; qr: string | null }>()
  await Promise.all(
    bookings.map(async (row) => {
      const amount = typeof row.amount === 'number' ? row.amount : null
      const stage = visitStage(
        {
          status: row.status as BookingStatus,
          end: new Date(row.end),
          amount,
          visitConfirmedAt: row.visitConfirmedAt ? new Date(row.visitConfirmedAt) : null,
        },
        new Date(),
      )
      const url =
        billingOn && stage === 'awaiting-scan'
          ? visitQrUrl(
              { ...row, locale: (row as { locale?: string | null }).locale },
              locale as Locale,
            )
          : null
      const qr = url ? await qrDataUrl(url) : null
      visit.set(row.id, { stage, qr })
    }),
  )

  const now = new Date()
  /** Consecutive rows on the same calendar day, in the order they arrived. */
  const days: Array<{ key: string; label: string; rows: BookingDoc[] }> = []

  for (const row of bookings) {
    const key = beirutDate(new Date(row.start))
    const last = days[days.length - 1]

    if (last?.key === key) {
      last.rows.push(row)
      continue
    }

    const named = beirutDayLabel(new Date(row.start), dataLocale(locale))
    days.push({
      key,
      label:
        key === today
          ? `${t('today')} · ${named}`
          : key === tomorrow
            ? `${t('tomorrow')} · ${named}`
            : named,
      rows: [row],
    })
  }

  return (
    <div className="mt-6">
      {days.map((day) => (
        <section key={day.key} className="partner-day mt-8 first:mt-0">
          <h2 className="border-ink-100 text-ink-500 border-b pb-2 font-mono text-[11px] uppercase tracking-[0.14em]">
            {day.label}
          </h2>

          <ul>
            {day.rows.map((row) => {
              const business = row.business
              const name = typeof business === 'object' && business ? (business.name ?? '') : ''
              const cancelled = row.status === 'cancelled'
              const moves =
                row.status === 'confirmed'
                  ? ownerVisitMoves(
                      {
                        subcategories:
                          typeof business === 'object' ? business?.subcategories : null,
                        start: new Date(row.start),
                      },
                      now,
                    )
                  : null
              const areaName = seatingAreaLabel(business, row.areaId ?? row.area, {
                indoor: booking('seatingAreaIndoor'),
                'indoor-smoking': booking('seatingAreaIndoorSmoking'),
                outdoor: booking('seatingAreaOutdoor'),
                'outdoor-smoking': booking('seatingAreaOutdoorSmoking'),
              })

              // A nightlife request: the night, table, package and occasion (17 December 2026).
              const night = nightlifeViewOf(row)

              /**
               * From `guest`, not from the populated relationship, which an owner
               * is not allowed to read. See ownerBookings. A booking whose
               * customer row has gone still renders, with the name missing.
               */
              const guestName = row.guest?.name || t('guestUnknown')

              /**
               * Nights, when a stay ends on a later Beirut day than it starts.
               * Never for a restaurant table (PRD §7): an 'open' table past
               * midnight is not a night, and the owner sees no end time.
               */
              const stay = ownerStayNights(row)
              const requested = row.status === 'pending' ? ago(row.createdAt, locale) : null

              return (
                <li
                  key={row.id}
                  className={`border-ink-100 flex gap-4 border-b border-s-[3px] py-4 ps-3 ${
                    STATUS_EDGE[row.status ?? ''] ?? 'border-s-ink-100'
                  } ${cancelled ? 'opacity-60' : ''}`}
                >
                  {/* The clock and the covers, together and first. `w-20` holds
                      the column steady whether the time is 09:00 or 20:00, so
                      the names beside it line up down the page. */}
                  <div className="w-20 shrink-0">
                    <p
                      className={`text-ink-900 font-mono text-lg tabular-nums ${
                        cancelled ? 'line-through' : ''
                      }`}
                    >
                      {beirutTime(new Date(row.start), dataLocale(locale))}
                    </p>
                    <p className="text-ink-500 mt-0.5 text-xs">
                      {(row.children ?? 0) > 0
                        ? t('peopleSplit', {
                            adults: Math.max(0, row.partySize - (row.children ?? 0)),
                            children: row.children ?? 0,
                          })
                        : t('people', { count: row.partySize })}
                    </p>
                  </div>

                  <div className="min-w-0 flex-1">
                    {/*
                      The status, on a phone.

                      It sits in its own column on the right at `sm` and above.
                      At 375px that column is wide enough for "Awaiting
                      confirmation" and narrow enough to crush everything beside
                      it: the guest's name wrapped onto two lines, the reference
                      onto three, and a one-sentence note onto four. Moving it
                      above the name on small screens gives the detail column
                      the whole width back.
                    */}
                    <p
                      className={`mb-1 text-xs font-medium sm:hidden ${
                        STATUS_TEXT[row.status ?? ''] ?? 'text-ink-500'
                      }`}
                    >
                      {status(row.status as BookingStatus)}
                    </p>

                    <p className={`${cancelled ? 'text-ink-500' : 'text-ink-900 font-medium'}`}>
                      {guestName}
                    </p>

                    {/*
                      Who this person is to the venue, in one line under their
                      name.

                      A dashboard that says "Rania Haddad, two people, 20:00"
                      tells a restaurant nothing it did not already know from
                      the request. Whether she has eaten there nine times is the
                      difference between a table and the good table, and it is
                      the venue's own record of its own guest - see withGuests
                      for why it can never become a report on where else she
                      eats.

                      The no-show count is the other half and reads harsher, so
                      it is only printed when it is not zero and it counts
                      rather than judges. It is the honest answer to the one
                      question an owner has when a request comes in for a
                      Saturday they could sell twice over. Dropped for a
                      cancelled row, where nobody is deciding anything.
                    */}
                    {/*
                      `visits` and `missed` are null when the history could not
                      be counted reliably - see OwnerBookingGuest. Null prints
                      nothing at all, which reads as "we do not know"; a low
                      number would read as fact and be acted on.
                    */}
                    {!cancelled &&
                    row.guest &&
                    ((row.guest.visits ?? 0) > 0 || (row.guest.missed ?? 0) > 0) ? (
                      <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                        {row.guest.visits ? (
                          <span className="text-ink-500">
                            {t('guestVisits', { count: row.guest.visits })}
                          </span>
                        ) : null}
                        {row.guest.missed ? (
                          <span className="text-state-danger">
                            {t('guestMissed', { count: row.guest.missed })}
                          </span>
                        ) : null}
                      </p>
                    ) : null}

                    {/*
                      A stay is not a time. A guesthouse booking read "14:00"
                      and nothing else, when what the venue plans by is the
                      check-out day, how many nights, and which room.
                    */}
                    {stay || row.roomType ? (
                      <p className="text-ink-700 mt-1 text-sm">
                        {stay
                          ? t('stayUntil', {
                              date: beirutDayLabel(new Date(row.end), dataLocale(locale)),
                              nights: stay,
                            })
                          : ''}
                        {stay && row.roomType ? ' · ' : ''}
                        {row.roomType ?? ''}
                      </p>
                    ) : null}

                    {/* Where they asked to sit, for a restaurant with seating areas. */}
                    {areaName ? <p className="text-ink-700 mt-1 text-sm">{areaName}</p> : null}

                    {night ? (
                      <div className="text-ink-700 mt-1 space-y-0.5 text-sm">
                        {night.event ? (
                          <p className="text-ink-900 font-medium">
                            {nightlife('eventBanner', {
                              name: night.event.name,
                              type: nightlife(`eventType.${night.event.type ?? 'other'}`),
                            })}
                          </p>
                        ) : null}
                        {night.tableName ? (
                          <p>
                            {night.tableName}
                            {night.smoking ? ` · ${nightlife('smoking')}` : ''}
                          </p>
                        ) : null}
                        {night.lines.map((line, at) => (
                          <p key={`${at}-${line.label}`}>
                            {line.label} · {formatUsd(line.amount)}
                          </p>
                        ))}
                        {night.total !== null ? (
                          <p className="font-medium">
                            {nightlife('total')} {formatUsd(night.total)}
                          </p>
                        ) : null}
                        {night.occasion ? (
                          <p>
                            {nightlife('occasionLabel')}: {night.occasion}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {row.status === 'pending' && requested ? (
                      <p className="text-gold-700 mt-1 text-xs">
                        {t('requestedAgo', { ago: requested })}
                      </p>
                    ) : null}

                    {row.status === 'pending' && row.ended ? (
                      <p className="border-gold-700 text-ink-700 mt-3 border-s-2 ps-3 text-sm">
                        {t('staleRequest')}
                      </p>
                    ) : null}

                    {/*
                      The listing's name only when there is more than one to tell
                      apart. With a single listing it repeats the page title on
                      every row and costs a line on the narrowest screen.
                    */}
                    <p className="text-ink-500 mt-1 text-xs">
                      {showBusiness ? `${name} · ` : ''}
                      {booking('reference')}{' '}
                      <span className="select-all font-mono">{row.reference}</span>
                    </p>

                    {/* The one thing a venue needs when the evening changes.
                        Shown, not hidden behind a click: ringing a guest to move
                        a table by an hour is the ordinary case. Dropped for a
                        cancelled booking - there is nobody to ring. */}
                    {row.guest?.phone && !cancelled ? (
                      <p className="mt-1 text-xs">
                        {/* `dir="ltr"`, or bidi reorders the groups of a phone
                            number on the Arabic page: +961 3 411 208 renders as
                            208 411 3 961+, which is not a typographic nicety -
                            it is a number somebody would dial wrong. Same
                            reason OpeningHoursTable pins its times. */}
                        <a
                          href={`tel:${row.guest.phone}`}
                          dir="ltr"
                          className={`${LINK} inline-block`}
                        >
                          {row.guest.phone}
                        </a>
                      </p>
                    ) : null}

                    {/* What the customer asked us to pass on. The reason a
                        kitchen needs to read this before the evening.

                        `dir="auto"`: a guest writes this in whichever language
                        they booked in, so an English note on the Arabic page
                        would otherwise have its full stop thrown to the left. */}
                    {row.notes && !cancelled ? (
                      <p
                        dir="auto"
                        className="text-ink-700 border-ink-100 mt-3 border-s-2 ps-3 text-sm"
                      >
                        {row.notes}
                      </p>
                    ) : null}

                    {/* Inline, on the row that needs answering. This is the only
                        thing on the page that costs somebody something while it
                        waits, and it used to require finding a filter first. */}
                    <BookingActions
                      id={row.id}
                      status={row.status as BookingStatus}
                      ended={row.ended}
                      started={row.started}
                      billing={billingOn}
                      amount={typeof row.amount === 'number' ? row.amount : null}
                      stage={visit.get(row.id)?.stage ?? 'closed'}
                      qr={visit.get(row.id)?.qr ?? null}
                      amountEnteredAt={row.amountEnteredAt ?? null}
                      fixedBill={fixedBillFor(row as Parameters<typeof fixedBillFor>[0])}
                      stay={isPricedStay(row as Parameters<typeof isPricedStay>[0])}
                      billChange={billChangeOf(row as Parameters<typeof billChangeOf>[0])}
                      visitConfirmedAt={row.visitConfirmedAt ?? null}
                      visitConfirmedBy={row.visitConfirmedBy ?? null}
                      ownerMoves={moves}
                      restaurant={
                        typeof business === 'object' &&
                        business !== null &&
                        isRestaurantListing(
                          Array.isArray(business.subcategories) ? business.subcategories : [],
                        )
                      }
                    />
                  </div>

                  <p
                    className={`hidden shrink-0 text-xs font-medium sm:block ${
                      STATUS_TEXT[row.status ?? ''] ?? 'text-ink-500'
                    }`}
                  >
                    {status(row.status as BookingStatus)}
                  </p>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
